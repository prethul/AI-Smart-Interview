# Credit operations

Default welcome grant 200, cost 50 and daily start limit one per Asia/Dhaka calendar day. Four default starts use the full grant across four eligible days. Configure initial values in backend/.env and later through /admin/settings. The persisted settings override environment defaults. Welcome changes apply to new wallets only. Each session retains its original price and timer configuration.

The verified profile and first wallet insert run in one transaction. A unique welcome key and unique wallet user ID prevent duplicate grants. post_credit locks the wallet and inserts a unique ledger record before applying its delta. Direct ledger changes are rejected. Account deletion cascades are allowed.

The setup request UUID identifies a repeated submission. A partial unique index enforces one active or waiting session per user. MAX_ACTIVE_INTERVIEWS_PER_USER is fixed at one by this database constraint. Waiting users hold no credits. Slot admission reserves spendable credits. Starting checks the open reservation. The wallet balance stays the same until the worker writes the report and settles the charge in one transaction. Failed provisioning, exhausted evaluation retries and cancellation release the hold. Repeating a submission or report job cannot charge twice. Sessions already charged by an older release keep their existing charge and refund semantics. Admin refunds use the same key.

Issue grants through /admin/users with a reason and refunds through /admin/interviews. Inspect /admin/credits and /admin/audit-logs. Balances are integer credits. Used credits are gross spend, with refunds recorded separately. There is no payment backend.
