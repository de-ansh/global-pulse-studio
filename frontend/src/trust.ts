import type { NarrationScript, ScriptBeat, SupportVerdictType } from './types';

export type Tone = 'ok' | 'warn' | 'bad' | 'none';
export interface Trust { label: string; tone: Tone; }

/** One vocabulary for "does a source back this?", used on claims and script lines alike. */
export const VERDICTS: Record<SupportVerdictType, Trust> = {
  supported: { label: 'Supported', tone: 'ok' },
  partly_supported: { label: 'Weak', tone: 'warn' },
  contradicted: { label: 'Contradicted', tone: 'bad' },
  not_addressed: { label: 'Needs source', tone: 'bad' },
  unverifiable: { label: 'Needs source', tone: 'bad' },
  not_checked: { label: 'Not checked', tone: 'none' },
};

/** A line with a valid citation is still "Not checked" until its source has been compared with it. */
export const lineTrust = (beat: ScriptBeat): Trust | null => {
  if (beat.support?.verdict === 'contradicted') return VERDICTS.contradicted;
  if (beat.issues?.length) return VERDICTS.not_addressed;
  if (beat.kind !== 'fact') return null;
  if (!beat.citations?.length) return VERDICTS.not_addressed;
  return VERDICTS[beat.support?.verdict ?? 'not_checked'] ?? VERDICTS.not_checked;
};

export const countTrust = (script: NarrationScript): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const act of script.content.acts)
    for (const beat of act.beats) {
      const t = lineTrust(beat);
      if (t) counts[t.label] = (counts[t.label] || 0) + 1;
    }
  return counts;
};
