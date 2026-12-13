import { useCallback, useEffect, useRef, useState } from 'react';
import { interpret, yesOrNo } from '../flow/speech';

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  abort(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

function recognitionClass(): (new () => Recognition) | undefined {
  const scope = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/** Follow-ups accepted without the wake word before it is needed again, so overheard talk cannot run on. */
const MAX_FOLLOW_UPS = 3;
/** How long after the wake word on its own the next thing said counts as the request. */
const AWAKE_MS = 8000;

export type VoiceMode = 'off' | 'once' | 'hands-free';

export interface Voice {
  supported: boolean;
  mode: VoiceMode;
  /** Hands-free only: the wake word was just heard and the next utterance is the request. */
  awake: boolean;
  /** Words recognised so far in the utterance being spoken. */
  interim: string;
  /** 'blocked' when Chrome refused the microphone; otherwise a short message or ''. */
  error: string;
  /** Mic button: listen for one request, or in hands-free mode skip the wake word once. */
  toggle: () => void;
  /** Hands-free only: treat the next thing said as a request, as in a conversation already under way. */
  expectFollowUp: () => void;
}

/**
 * Voice input for the side panel, built on the browser's speech recognition.
 * `handsFree` keeps it listening for the wake word; otherwise it listens for one request per press.
 */
export function useVoice(options: {
  handsFree: boolean;
  /** A confirmation card is showing, so a spoken yes or no answers it. */
  asking: boolean;
  onRequest: (text: string) => void;
  onAnswer: (approve: boolean) => void;
}): Voice {
  const Recognizer = recognitionClass();
  const [mode, setMode] = useState<VoiceMode>('off');
  const [awake, setAwake] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const wanted = useRef<VoiceMode>('off');
  const awakeUntil = useRef(0);
  const followUps = useRef(0);
  const speaking = useRef(false);
  const latest = useRef(options);
  latest.current = options;

  const stop = useCallback(() => {
    wanted.current = 'off';
    recognition.current?.abort();
    recognition.current = null;
    setMode('off');
    setInterim('');
    setAwake(false);
  }, []);

  const start = useCallback(
    (next: Exclude<VoiceMode, 'off'>) => {
      if (!Recognizer) return;
      recognition.current?.abort();
      const rec = new Recognizer();
      rec.continuous = next === 'hands-free';
      rec.interimResults = true;
      rec.lang = navigator.language || 'en-US';
      wanted.current = next;

      rec.onresult = (event) => {
        let partial = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i]!;
          const said = result[0].transcript;
          if (!result.isFinal) {
            partial += said;
            continue;
          }
          const { asking, onAnswer, onRequest } = latest.current;
          if (wanted.current === 'once') {
            if (said.trim()) onRequest(said.trim());
            continue;
          }
          // While a reply is being read out the microphone hears it too; none of that is the user.
          if (speaking.current) continue;
          const answer = asking ? yesOrNo(said) : null;
          if (answer !== null) {
            onAnswer(answer);
            continue;
          }
          const heard = interpret(said, Date.now() < awakeUntil.current);
          if (heard.kind === 'wake') {
            // Saying the wake word also interrupts a reply that is being read aloud.
            chrome.tts.stop();
            awakeUntil.current = Date.now() + AWAKE_MS;
            setAwake(true);
            setTimeout(() => Date.now() >= awakeUntil.current && setAwake(false), AWAKE_MS + 50);
          } else if (heard.kind === 'command') {
            // Said with the wake word, this starts the count of follow-ups again.
            if (interpret(said, false).kind === 'command') followUps.current = 0;
            chrome.tts.stop();
            awakeUntil.current = 0;
            setAwake(false);
            onRequest(heard.text);
          }
        }
        setInterim(wanted.current === 'once' || Date.now() < awakeUntil.current ? partial : '');
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError('blocked');
          stop();
        } else if (event.error === 'audio-capture') {
          setError('No microphone was found.');
          stop();
        } else if (event.error === 'network') {
          setError('Speech recognition needs an internet connection.');
          stop();
        }
        // 'no-speech' and 'aborted' are routine; onend decides whether to keep listening.
      };

      rec.onend = () => {
        if (recognition.current !== rec) return;
        if (wanted.current === 'hands-free') {
          // Chrome ends long recognition sessions by itself; pick up again after a short pause.
          setTimeout(() => wanted.current === 'hands-free' && recognition.current === rec && start('hands-free'), 300);
        } else {
          recognition.current = null;
          wanted.current = 'off';
          setMode('off');
          setInterim('');
        }
      };

      recognition.current = rec;
      setError('');
      setMode(next);
      try {
        rec.start();
      } catch {
        // start() throws if called twice in quick succession; onend will recover.
      }
    },
    [Recognizer, stop],
  );

  useEffect(() => {
    if (options.handsFree && Recognizer) start('hands-free');
    else if (wanted.current === 'hands-free') stop();
    return () => {
      if (wanted.current === 'hands-free') stop();
    };
  }, [options.handsFree, Recognizer, start, stop]);

  const expectFollowUp = useCallback(() => {
    if (wanted.current !== 'hands-free' || followUps.current >= MAX_FOLLOW_UPS) return;
    followUps.current += 1;
    awakeUntil.current = Date.now() + AWAKE_MS;
    setAwake(true);
    setTimeout(() => Date.now() >= awakeUntil.current && setAwake(false), AWAKE_MS + 50);
  }, []);

  useEffect(() => {
    if (mode !== 'hands-free') return;
    const timer = setInterval(() => void chrome.tts.isSpeaking().then((value) => (speaking.current = value)), 250);
    return () => {
      clearInterval(timer);
      speaking.current = false;
    };
  }, [mode]);

  const toggle = useCallback(() => {
    chrome.tts.stop();
    if (wanted.current === 'hands-free') {
      awakeUntil.current = Date.now() + AWAKE_MS;
      setAwake(true);
      setTimeout(() => Date.now() >= awakeUntil.current && setAwake(false), AWAKE_MS + 50);
    } else if (wanted.current === 'once') {
      stop();
    } else {
      start('once');
    }
  }, [start, stop]);

  return { supported: !!Recognizer, mode, awake, interim, error, toggle, expectFollowUp };
}
