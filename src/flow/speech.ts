/** Pure helpers for voice input. The recogniser itself lives in the side panel. */

// "Flow" alone is an everyday word, so it only counts after a greeting. "SmartFlow" counts either way.
const WAKE = /\b(?:(?:hey|hi|ok|okay|hello)[\s,]+(?:smart[\s-]?flow|flow)|smart[\s-]?flow)\b[\s,.!?:]*/i;

export type Heard = { kind: 'ignored' } | { kind: 'wake' } | { kind: 'command'; text: string };

/**
 * Interprets one finished utterance in hands-free mode. Speech is ignored unless it
 * contains the wake word, or the wake word was just said on its own (`awake`).
 */
export function interpret(transcript: string, awake: boolean): Heard {
  const said = transcript.replace(/\s+/g, ' ').trim();
  if (!said) return { kind: 'ignored' };
  const match = WAKE.exec(said);
  if (match) {
    const rest = said.slice(match.index + match[0].length).trim();
    return rest ? { kind: 'command', text: rest } : { kind: 'wake' };
  }
  return awake ? { kind: 'command', text: said } : { kind: 'ignored' };
}

/** A spoken answer to a confirmation card. Anything unclear is left for the buttons. */
export function yesOrNo(transcript: string): boolean | null {
  const said = transcript.toLowerCase().replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(yes|yeah|yep|yup|sure|ok|okay|confirm|approve|go ahead|do it|allow|please do)( please| flow)?$/.test(said)) return true;
  if (/^(no|nope|nah|cancel|stop|deny|don't|do not|never mind|nevermind)( thanks| thank you| flow)?$/.test(said)) return false;
  return null;
}

/** Makes a reply pleasant to hear: drops markdown marks, code fences and bare links. */
export function forSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s*(?:[#>*-]+|\d+\.)\s+/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

/** Words that close a spoken conversation, so listening for follow-ups stops. */
export function isGoodbye(transcript: string): boolean {
  const said = transcript.toLowerCase().replace(/[^a-z\s']/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(ok |okay )?(thanks |thank you )?(good ?bye|bye|bye bye|that's all|that is all|that'?s it|that will be all|i'?m done|we'?re done|stop listening|go to sleep|never ?mind|nothing|no thanks|no thank you|thanks|thank you)( for now| thanks| thank you)?$/.test(said);
}

/** Wraps 16 kHz, 16-bit mono samples (base64) in a WAV file (base64). */
export function pcmToWav(pcmBase64: string, sampleRate = 16000): string {
  const pcm = Uint8Array.from(atob(pcmBase64), (c) => c.charCodeAt(0));
  const wav = new Uint8Array(44 + pcm.length);
  const view = new DataView(wav.buffer);
  const ascii = (offset: number, text: string) => [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, pcm.length, true);
  wav.set(pcm, 44);
  let binary = '';
  for (let i = 0; i < wav.length; i += 0x8000) binary += String.fromCharCode(...wav.subarray(i, i + 0x8000));
  return btoa(binary);
}
