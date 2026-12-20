# Changelog

## 0.8.6

**New**

- **Always on Top.** A new pin in the title bar, left of Minimize, keeps the app visible over your other windows, like your browser or your game. Click it again to turn it off. The same switch is in Settings > Appearance > Window. It's off until you turn it on, and the app remembers your choice after a restart. Games in exclusive fullscreen still cover the app, because Windows doesn't allow anything above them: set the game to borderless or windowed fullscreen instead.

**Fixed**

- **YouTube's daily limit is explained.** When YouTube's daily quota is used up, the app now says so and tells you when it resets (midnight Pacific Time), instead of showing Google's raw error. If that happens while the app starts, it no longer gets stuck on "Connecting": it tries again every 10 minutes by itself.

## 0.8.5

**New**

- **See what Streamer.bot is doing.** If you use Streamer.bot with the app, its logo now sits next to Saved messages, with a green dot while an action runs. Click it for a list of the actions running now and the last 200 that ran. Open any of them for its queue, the viewer who started it, how long it waited and ran, every variable and every step. Copy a value or everything, run the action again, or search by action, viewer or variable. Streamer.bot doesn't tell apps which actions are still waiting in a queue, so those only show if you started them from the app.
- **A log of your Streamer.bot actions.** Finished actions are saved as plain text, one file per stream, in `user-data/logs/streamer.bot-actions-history`. The app keeps your last 10 streams, for 29 days at most. Variables that look like passwords or keys are left out, and so are actions you keep out of Streamer.bot's own history. **Open logs** in the list opens the folder. To turn it off and delete the logs: Settings > Connections > Streamer.bot > Save Streamer.bot Actions.

**Changed**

- **YouTube's own icon, everywhere.** The YouTube icon is now YouTube's official one, a little bigger. In chat and in events, click it to open the YouTube tab.
- **YouTube data is cleaned up every day.** Saved YouTube chat and events older than 29 days are now also deleted while the app stays open, not only when it starts. The names of YouTube chatters you ignore or highlight are refreshed every month, and removed when you log out of YouTube.
- **A clearer privacy policy.** The [privacy policy](https://multichat.nonamefound.lol/privacy) now lists what the app stores, why, and for how long, one item at a time.
