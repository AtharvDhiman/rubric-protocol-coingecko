# Telegram alert delivery

Telegram is optional. The in-app inbox still records market, job, settlement and verifier notices.

Configure a dedicated `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_NAME` and a random URL-safe `TELEGRAM_WEBHOOK_SECRET` of at least 32 characters in the production secret store. Use the Telegram Bot API `setWebhook` method with `https://rubric-protocol-coingecko.vercel.app/api/scout/telegram`, the same webhook secret, and `message` updates. Keep the bot token inside environment variables and HTTPS requests to the fixed Telegram API origin.

A user signs a one-time invitation with their wallet, opens the private bot chat and presses Start, then signs a confirmation for that pending link. The invitation expires after ten minutes. The wallet can change its severity and cooldown preferences, inspect attempt history, or disconnect. Delivery begins with events created after confirmation. Market messages list the observation, condition, source and link back to Rubric.

The existing authenticated Scout dispatcher drains at most four distinct wallets per check. It saves a sending record first. Telegram's explicit rate limit permits up to three attempts, subject to cooldown. Timeout or interrupted receipt recording is visible as uncertain to avoid delivering duplicate messages. Telegram cannot authorize financial settlement.

The fixture tests cover valid and invalid linkage, explicit rate limits, ambiguous receipts and suppression of delivery to disconnected or already-served wallets. Live delivery remains pending a configured bot and a consenting recipient. [Telegram webhook reference](https://core.telegram.org/bots/api#setwebhook)
