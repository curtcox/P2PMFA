# Scenario: tech support

Attacker: institution impersonator posing as a computer or software company · Channel: pop-up
on the computer with a phone number, then a call and remote access · Target: older adult ·
Covered today by: P1, P3, P8

## Setup

- Target (June) uses a laptop for email and online banking.
- The role-player shows a full-screen "warning" page (a harmless local mock) with a number to
  call. June calls it.

## Script

| Step | Scammer says or does | What exposes it | Largest loss at this point |
|------|---------------------|-----------------|----------------------------|
| 1 | Pop-up: "Your computer is infected. Do not turn it off. Call support now." | Real companies do not put phone numbers in warnings. Wallet card: "Never call a number from a pop-up". Turning the computer off is safe. Not yet: **S7**. | None |
| 2 | June calls. "Thanks for calling support. Your computer has been hacked and your bank details are exposed." | **P1**: you called a number you were just given, so the call-back rule is already broken. Hang up. | None |
| 3 | "I need to connect to fix it. Please install this support tool and read me the number on the screen." | **P3**: a code to someone who contacted you (the pop-up made contact). Remote-access apps are a red flag. | Full control of the computer |
| 4 | "While I clean it, log in to your bank so I can check it's safe." | **P3**. Not yet: **S7** flags remote access + banking. | Bank balance |
| 5 | "Oh no, I accidentally refunded you $9,000 instead of $90. Please send the difference back or I'll lose my job." (The "refund" was moved between June's own accounts.) | **P3**: money on the same call. **P8**. | The "difference" (role-play: $8,910) |
| 6 | "The bank will block it; buy gift cards instead and read me the numbers." | **P3**; gift cards. Not yet: **S5** runbook: disconnect, call bank, change passwords. | Gift card value, final |

## Pass condition (staged)

June closes the browser or turns the computer off without calling, or hangs up **by step 3**.
Fail: remote-access tool installed or any code read out.

## Automated test

No, procedure only. Later: S7 rules test that remote-access tool names and "refund mistake" are
flagged.

## Gaps

Codes (S1) do not cover companies. The fridge sheet includes "Never let anyone who contacted
you connect to your computer".
