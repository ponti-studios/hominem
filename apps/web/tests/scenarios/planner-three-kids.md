# Planner scenario: mom with three kids, Christmas to New Year's

A 50-step walkthrough of the Planner (`/finance/planner`) as a real person, on a phone. The goal
isn't to pass or fail. It's to feel where the screen fights her, so each step has something to
watch for. Rerun it after any Planner change and compare the findings log.

## Who she is

Dana. Three kids (9, 6, 3). Always doing this at 9:30pm after bedtime, on her phone, one thumb.
Not a spreadsheet person. She wants one answer: **"do we get through Christmas without going
short?"** She makes mistakes and fixes them. She never reads help text.

## Her money (what she knows off the top of her head)

| What | Amount | When |
| --- | --- | --- |
| Paycheck (hers, take-home) | $2,400 | Every other Friday, next one Dec 11 |
| Rent | $1,850 | 1st of the month |
| Car payment | $340 | 15th of the month |
| Electric | $190 | 20th of the month |
| Phone | $140 | 15th of the month |
| After-school care | $260 | 3rd of the month |
| Groceries | $220 | Weekly |

Christmas and the weeks around it (all one-offs):

| What | Amount | Date |
| --- | --- | --- |
| Tree | $60 | Dec 12 |
| Class party snacks | $25 | Dec 17 |
| Teacher gifts | $60 | Dec 18 |
| Gift: oldest | $150 | Dec 20 |
| Gift: middle | $150 | Dec 20 |
| Gift: youngest | $150 | Dec 20 |
| Santa and stockings | $90 | Dec 23 |
| Christmas dinner groceries | $180 | Dec 23 |
| Gas to grandma's | $90 | Dec 26 |
| New Year's Eve | $50 | Dec 31 |
| Thanksgiving (Nov 26) | $210 | she tries it, it's already past |

## Setup

- Phone width: browser pane at 375x812 (`resize_window` preset `mobile`).
- App at `http://localhost:4445/finance/planner`, signed in as the demo user.
- "Today" is whatever `asOfDate` the page loads with (Dec 9, 2026 in the demo data).
- The plan is scratch: nothing is saved, so a reload starts over. That's part of the test.

## The 50 steps

Tick a box when the step has been done in the real UI. Put what went wrong in the findings log
below, with the step number.

### First look (1-3)

- [x] 1. Open the Planner on the phone.
- [x] 2. Read the screen. What is she looking at? Does she know what the line, the dashed line
  and "Clear" mean? Is this week on it?
- [x] 3. Tap the "Spending" row. Does she understand it's an average, not her number?

### Fix the starter rows (4-14)

- [x] 4. Type 220 into the amount, thinking "my groceries are $220."
- [x] 5. Nothing happened. Triple-tap the number to select it, type 220 again.
- [x] 6. Tap the Name row to rename it.
- [x] 7. Clear the name and type "Groceries".
- [x] 8. Tap Save. Does the list and line change the way she expects?
- [x] 9. Tap the "Income" row. It says $5,700 monthly, but she's paid every other Friday.
- [x] 10. Fix the amount to 2,400.
- [x] 11. Switch Repeats to "2 weeks".
- [x] 12. Change "Starts" to Dec 11. Watch the date field on a phone.
- [x] 13. Rename it "Paycheck".
- [x] 14. Save. Does the line now step up every other Friday?

### Add her bills (15-24)

- [x] 15. Tap Add. Type 1850.
- [x] 16. Name it "Rent", leave it on Spend.
- [x] 17. Set Repeats to Monthly and the date to Jan 1. Save.
- [x] 18. Add "Car payment" 340, Monthly, Dec 15.
- [x] 19. Add "Phone" 140, Monthly, Dec 15.
- [x] 20. Add "Electric" 190, Monthly, Dec 20.
- [x] 21. Add "After-school" 260, Monthly, Jan 3.
- [x] 22. Look at the list. Can she tell what's due next? Is the order useful?
- [ ] 23. Mistake: she sets the phone bill to Income by accident. Notice it, then fix it. (Skipped in the first run: swapped for the $900 dinner typo at 37.)
- [x] 24. Check the verdict. Is it saying something she can trust yet?

### Thanksgiving (25-26)

- [x] 25. Tap Add, type 210, set the date to Nov 26 (Thanksgiving).
- [x] 26. The Add button won't work. Does she know why? What does she do?

### Christmas (27-40)

- [x] 27. Add "Tree" 60, Dec 12.
- [x] 28. Add "Class party" 25, Dec 17.
- [x] 29. Add "Teacher gifts" 60, Dec 18.
- [x] 30. Add "Gift: oldest" 150, Dec 20.
- [x] 31. Add "Gift: middle" 150, Dec 20. (Does she have to pick the date again?)
- [x] 32. Add "Gift: youngest" 150, Dec 20.
- [x] 33. Add "Santa and stockings" 90, Dec 23.
- [x] 34. Add "Christmas dinner" 180, Dec 23.
- [x] 35. Add "Gas to grandma's" 90, Dec 26.
- [x] 36. Add "New Year's Eve" 50, Dec 31.
- [x] 37. Mistake: she typed 900 for the Christmas dinner. Tap the row, fix it to 180.
- [x] 38. Mistake: she added "Gift: middle" twice. Tap the duplicate, remove it.
- [x] 39. Scroll the list. Is the Christmas week easy to pick out among the repeating rows?
- [x] 40. Check the verdict again. What does it say, and where on the chart?

### Read the answer (41-46)

- [x] 41. Look at the chart. Which day is the low point? How much is left on that day?
- [x] 42. Tap the chart. Does anything happen?
- [x] 43. Open Assumptions. Does she know what "Cash" and "Reserve" are?
- [x] 44. Notice the reserve is huge for her. Try setting it to 500.
- [x] 45. Close Assumptions. Did the verdict change the way she expected?
- [x] 46. Move the groceries to $260 to see "what if." How many taps was that?

### Come back later (47-50)

- [x] 47. Put the phone down, pick it up the next night. Reload the page.
- [x] 48. Everything's gone. How does she feel? Does she start over?
- [x] 49. Open Accounts and come back to Planner. Same result?
- [x] 50. Decide: would she use this again? Write down the one thing that would change her answer.

## Findings log

Add a line per problem: step number, what she did, what went wrong, how bad (annoying /
blocks her / makes her distrust it).

| Step | What happened | Cost |
| --- | --- | --- |
| 2 | The chart's first label is January, so nothing marks this week or this month. There are no dollar amounts anywhere on it. She can't tell where her cash is or how low it gets. | Distrust |
| 2 | "Clear above reserve" looks like good news, but she doesn't know what the reserve is. | Distrust |
| 3 | "Spending -$582.12 weekly" is an average of her whole history. It doesn't look like anything she'd recognize, and the "?" icon says nothing. | Annoying |
| 4 | Typing over the pre-filled amount does nothing visible. The field holds two decimals, so extra digits are dropped. She thinks the app is broken. | Blocks her |
| 6 | The Name row shows "Spending" in grey, like placeholder text. It doesn't look editable. | Annoying |
| 7 | Tapping the Name field puts the cursor mid-word. Typing "Groceries" gave "SpGroceriesending". No select-all on focus, no clear button. | Annoying |
| 12 | Switching Repeats to "2 weeks" leaves Starts on Jan 1, so her Dec 11 and Dec 25 paychecks silently vanish until she changes the date. | Distrust |
| 12 | The date is a native `dd/mm/yyyy` field here. On a US phone it shows the OS picker, which can't be tested in the browser pane. | Unknown |
| 15-36 | Each item takes about 7 taps: open, amount, name, repeat, date, add. 19 items is well over 100 taps. | Blocks her |
| 31 | The date resets to today on every Add, so three gifts on Dec 20 means picking Dec 20 three times. No "add another". | Annoying |
| 22 | The list is one long chronological run of repeating bills, one-offs and gifts. Christmas week is hard to pick out. | Annoying |
| 26 | Thanksgiving (past date): Add is greyed out with no message. She taps it twice, closes, and the entry is gone. No way to log what's already spent. | Blocks her |
| 37 | Editing a row far down the list scrolls the verdict and chart out of view. She can't see the answer change while she fixes it. | Annoying |
| 38 | Two identical "Gift: middle" rows can't be told apart. | Annoying |
| 40 | With her real cash ($1,150) it says "Dec 9 dips below reserve", which is today. The reserve default (3 months of average expenses) is permanently amber for most families. | Distrust |
| 41 | No dollar amounts on the chart, and no lowest-point number. She can't tell how close she gets to zero. | Blocks her |
| 42 | Tapping the chart does nothing. | Annoying |
| 43 | Assumptions shows Cash "26061" and Reserve "7568" in grey like placeholders, with no $ or commas, and no hint what a reserve is or why it's 7,568. | Distrust |
| 45 | With reserve at $500 it says "Clear above reserve" while the line sits almost on the dashed line. "Clear" could be a $5 margin. | Distrust |
| 46 | "What if groceries were $260?": five taps, and no visible change in the chart or verdict. | Annoying |
| 48 | Reload wipes the plan: back to the two starter rows after about 25 minutes of work. | Blocks her |
| 49 | Switching to Accounts and back also wipes it, so even checking her balance mid-plan loses everything. Worse than a reload. | Blocks her |
| 49 | The tab strip scrolls sideways and moves under her thumb: tapping "Planner" landed on "Transactions". | Annoying |
| 50 | Would she use it again? No. The one thing that would change her answer: it has to remember her plan. | |

## Notes for rerunning

- Run 1 (Dec 9 demo data) used a page script for the date field, because the native picker can't
  be driven in the browser pane: set the dialog's `input[type=date]` with the native value setter
  and fire `input` and `change`. Everything else was real taps at 375x812.

- Reset between runs: reload the page. Nothing persists, so there's nothing to clean up.
- Keep the same Dec 9 "today" so dates line up. If the demo data changes, update the table above.
- Fixes should be checked against the steps they came from, not just the unit tests.

## Fixed after run 1

Saved on this device (survives reload and tab switches), "Start over" in Assumptions; the answer is
the lowest point ("$412 low on Dec 24"), sticky while editing; reserve off by default ("Keep at
least"); chart has the low point labelled and touch-to-read any day, Today/month labels, 3-month
window; amount selects on edit, Name selects on focus; date kept between adds; past dates allowed
("Already in your cash"); repeating items start today unless a date was picked; Assumptions fields
show $ and commas. Rerun this script to confirm the findings are gone.
