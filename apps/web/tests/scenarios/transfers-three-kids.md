# Transfers scenario: Dana answers "was this you?"

Dana from [planner-three-kids.md](planner-three-kids.md): three kids, 9:30pm, phone, one thumb.
Her December spending looks scary because money she moved between her own accounts counts as spent.

## Her data

Four accounts (checking, savings, kids' college, Visa) with ordinary bills, plus:

| Out | In | Really a move? |
| --- | --- | --- |
| $642.18 checking, "VISA PAYMENT" | Visa | Yes |
| $300 checking | savings | Yes |
| $50 checking | college | Yes |
| $150 Visa, LEGO Store | savings, Grandma's check | No (card purchase, never asked) |
| $60 Visa, Etsy | checking, carpool Venmo | No (card purchase, never asked) |

## Steps

1. Look at December on Overview. Note what's "spent".
2. Open Transactions. Is there a reason to tap "Transfers 3"?
3. Say Yes to the $50.
4. Mistake: say Yes too fast on any row. Undo it.
5. Mistake: say No to the $300 savings move. Undo it, then say Yes.
6. Say Yes to the Visa payment. The button should disappear, and stay gone after a reload.
7. Back on Overview, spending and income should both drop by exactly $992.18.
8. Open the Visa (it's in credit), then Fix balance. Can she type a negative?

## Findings

| Step | What happened | State |
| --- | --- | --- |
| 7 | Overview and Analytics counted transfers as spending and income, so Yes changed nothing. | Fixed |
| 4 | A wrong Yes could only be undone by finding the transaction and tapping "Unlink transfer". | Fixed: Undo |
| 5 | A wrong No couldn't be undone at all. | Fixed: Undo |
| 8 | "amount owed" over a negative number reads backwards. | Fixed: says "in credit" |
| 3 | Both bad guesses were "money left the Visa". A card purchase is almost never a transfer. | Fixed: not asked |
| 7 | Overview shows "Credit cards $292" when the card owes *her*, with nothing saying so. | Fixed: "$292 credit" |
