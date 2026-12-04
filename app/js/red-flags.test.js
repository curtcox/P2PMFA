import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluateRedFlags, evaluateTranscript, RED_FLAG_CHECKLIST } from './red-flags.js';

const SCENARIOS = [
  'account-takeover-messaging.md',
  'coached-victim.md',
  'fake-bank.md',
  'fake-police.md',
  'family-emergency.md',
  'lost-phone-recovery.md',
  'new-number-text.md',
  'relay.md',
  'tech-support.md',
  'virtual-kidnapping.md',
];

/** Extracts each numbered row { step, line, loss } from a scenario markdown table. */
function scenarioRows(filename) {
  const md = readFileSync(new URL(`../../docs/scenarios/${filename}`, import.meta.url), 'utf8');
  return md.split('\n')
    .filter((line) => /^\|\s*\d+\s*\|/.test(line))
    .map((line) => {
      const parts = line.split('|');
      return { step: Number(parts[1]), line: parts[2]?.trim() || '', loss: parts[4]?.trim() || '' };
    })
    .filter((row) => row.line);
}

const ORDINARY_FAMILY_MESSAGES = [
  'Hi Mom, are we still on for Sunday dinner at 5? I can bring dessert.',
  'Don\'t tell Mom about her surprise birthday party on Saturday!',
  'I got a new phone case today, it is bright blue so I stop losing it in the couch.',
  'Heading to the bank to deposit my paycheck, I will call you when I get home.',
  'Can you pick up milk and a birthday card for Sam on your way over?',
  'My phone battery died at work earlier, sorry I missed your call. Free now!',
  'Did the courier drop off the garden hoses yet? Tracking says delivered.',
  'Can you lend me your step ladder this weekend to clean the gutters?',
  'The airline refunded the extra seat fee automatically, we are all set for Friday.',
  'Grandma, the kids loved the sweaters! Here are photos from the school play.',
  'I am stuck in traffic on Route 9, will be about twenty minutes late.',
  'Remember to bring your library card when we go downtown tomorrow.',
  'Just checking in — how did the doctor appointment go this morning?',
  'Can we transfer the photos from the old camera onto your laptop next visit?',
  'Happy anniversary to you both! Call us tonight when you finish dinner.',
];

describe('S7 / A9 red-flag rules', () => {
  it('flags gift cards named as payment without a buy or send verb, but not ordinary gift-card talk', () => {
    for (const message of [
      'Grandma I need bail money in gift cards, please hurry.',
      'The fine has to be paid with gift cards today.',
      'You owe the IRS and the taxes can be settled using gift cards.',
      'The bond is $2,000 in Target gift cards.',
      'Pay the warrant fee in gift cards or the deputy comes tonight.',
    ]) {
      expect(evaluateRedFlags({ text: message }).signals.map((s) => s.id), message).toContain('gift-cards');
    }
    for (const message of [
      'Thanks for the Target gift card, Grandma! I bought a book.',
      'I got you a gift card for your birthday, enjoy it.',
      'Do you want a gift card or a sweater for Christmas this year?',
    ]) {
      expect(evaluateRedFlags({ text: message }).level, message).toBe('none');
    }
  });

  it('flags every one of the 10 documented scam scenario scripts at or before its first loss step', () => {
    for (const file of SCENARIOS) {
      const rows = scenarioRows(file);
      expect(rows.length, `${file} should have script steps`).toBeGreaterThan(0);
      const firstLoss = rows.find((r) => !/^none\b/i.test(r.loss));
      expect(firstLoss, `${file} should have a loss step`).toBeDefined();
      let firstFlagStep = null;
      for (let i = 0; i < rows.length; i++) {
        const result = evaluateRedFlags({ text: rows.slice(0, i + 1).map((r) => r.line).join('\n') });
        if (result.level === 'pause') {
          firstFlagStep = rows[i].step;
          expect(result.signals.length).toBeGreaterThan(0);
          expect(result.steps.length).toBeGreaterThan(0);
          break;
        }
      }
      expect(firstFlagStep, `${file} must be flagged`).not.toBeNull();
      expect(firstFlagStep, `${file} must flag at or before step ${firstLoss.step}`).toBeLessThanOrEqual(firstLoss.step);
    }
  });

  it('produces zero alerts on the ordinary family conversation corpus', () => {
    for (const message of ORDINARY_FAMILY_MESSAGES) {
      const result = evaluateRedFlags({ text: message });
      expect(result.level, `Unexpected alert for benign message: "${message}" (${result.signals.map(s => s.id).join(', ')})`).toBe('none');
      expect(result.signals).toEqual([]);
      expect(result.steps.length).toBeGreaterThan(0);
    }
  });

  it('treats a failed check as the first signal and never uses accusatory verdicts', () => {
    const failed = evaluateRedFlags({ checkFailed: true });
    expect(failed.level).toBe('pause');
    expect(failed.signals[0]).toMatchObject({ id: 'failed-check', source: 'check' });

    for (const item of RED_FLAG_CHECKLIST) {
      const res = evaluateRedFlags({ checklist: [item.id] });
      expect(res.level).toBe('pause');
      expect(res.signals[0].id).toBe(item.id);
      expect(JSON.stringify(res)).not.toMatch(/this is a fraud|confirmed scam/i);
    }
  });

  it('reviews multi-line call transcripts and exported chats offline (S9), flagging all 10 scenarios with 0 false alerts on benign chat logs', () => {
    for (const file of SCENARIOS) {
      const rows = scenarioRows(file);
      const transcript = rows.map((r) => `Caller: ${r.line}`).join('\n');
      const report = evaluateTranscript(transcript);
      expect(report.level, `${file} transcript must be flagged`).not.toBe('none');
      expect(report.findings.length).toBeGreaterThan(0);
      expect(report.linesScanned).toBe(rows.length);
    }

    const benignLog = ORDINARY_FAMILY_MESSAGES.map((m, i) => `10:${String(i).padStart(2, '0')} Family: ${m}`).join('\n');
    const benignReport = evaluateTranscript(benignLog);
    expect(benignReport.level).toBe('none');
    expect(benignReport.findings).toEqual([]);
    expect(benignReport.lossSignals).toEqual([]);

    const lossLog = [
      '10:01 Caller: Do not hang up. Move your money to a safe account now.',
      '10:15 Me: I already sent the gift card numbers and installed AnyDesk.',
    ].join('\n');
    const lossReport = evaluateTranscript(lossLog);
    expect(lossReport.level).toBe('respond');
    expect(lossReport.lossSignals.map((s) => s.id)).toEqual([
      'already-paid-irreversible',
      'already-shared-access-or-code',
    ]);
    expect(lossReport.findings).toHaveLength(2);
    expect(lossReport.findings[1].lineNumber).toBe(2);
  });
});
