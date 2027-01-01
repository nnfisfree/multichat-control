# Changelog

## 1.1.0

A new bottom bar, Kick rewards next to the Twitch ones, and deleted messages you can read with a click.

**New**

- **A new bottom bar.** The clock and date are on the left. In the middle, a sign lights up when you go live, next to your stream time, bitrate, FPS and CPU, and your followers on every platform. Point at it for the full card, as before. In a narrow window the less important numbers hide first.
- **Kick rewards.** The rewards window now shows your Kick channel points next to your Twitch rewards and Power-ups, with one search for both. Kick needs its own login there, once: click the gem icon, pick Kick, then **Sign in to Kick**.
- **Read deleted messages.** Click "message deleted" in chat to see what the message said, on Twitch, YouTube and Kick. Click again to hide it. The text is never saved, so it's gone when you close the app.
- **Reset the App.** Settings > App > Reset puts every setting back to default and deletes your logins. It asks twice before doing anything.

**Changed**

- **A shorter About.** My Story, Free & Open, Support and In Memory are easier to read. My Story shows the last five releases and NoNameFound's stream widgets, a list that updates by itself.
- **The version is back** next to the app's name in the title bar.

**Fixed**

- **Logging out of Kick** now also logs you out of Kick's page in the rewards window.

## 1.0.1

The first official release.

**New**

- **A new user card.** Click a name to see their badges as icons, how long they've followed and subscribed, and on Twitch how many subs they've gifted and how many Bits they've used in your channel. All their messages are in one list you can scroll and search. The card opens next to your mouse pointer without covering the message, and you can drag it. Twitch only tells apps about gifted subs when someone gifts, so the card says so if it hasn't seen a total yet.
- **A calmer top.** Connections, search, users and settings moved into the title bar. The row below has only your chats, each with its own viewers, and Events. An app that isn't open, like OBS, no longer looks like a problem. A login that ran out does, and that platform keeps its tab until you fix it.
- **Real northern lights.** The background of MCC Black and MCC Light now moves like the real thing and uses less of your graphics card than before. It slows down by itself on a weaker PC. Animate Skin in Settings > Appearance keeps it still.
- **Copy Diagnostics.** Something wrong? Settings > App > Help copies your versions, connections and the last log lines, ready to paste into a bug report. You can read what gets copied and what's left out first. The buttons next to it open the bug report on the website or GitHub.

**Changed**

- **YouTube finds your stream sooner.** The app asks YouTube less while you're offline and looks right away when your streaming app goes live.
- **Shared Chat is quieter.** The bar and the "from" tag use your skin's own calm colours.
- **Rounded corners for new installs.** If you already use the app, yours stay as they are.

**Fixed**

- **YouTube could use up its daily limit.** When a stream ended but YouTube still listed it as live, the app kept asking without a pause.
- **No password box for Speaker.bot.** Speaker.bot has no password, so the box is gone from Settings.

## 0.9.0

**New**

- **Twitch Shared Chat.** When you stream together with other Twitch channels, a bar at the top of chat shows everyone you're live with, with their pictures, like on Twitch. It changes when someone joins or leaves. Messages from the other channels show up in your chat with the picture of the channel they came from and a "from" tag in that streamer's colours. Your own viewers' messages look the same as always. To see only your own chat, turn off **Show Partners' Messages** in Settings > Chat > Platforms > Twitch.
- **MCC Black and MCC Light.** MultichatControl's own skins, with slow northern lights behind the chat. The logo peeks out from the bottom, looks around, and jumps up smiling when you get a sub or a gift. New installs start with MCC Black. If you already use the app, you keep your skin. Animate Skin in Settings > Appearance keeps them still.
- **Your skin glows.** In Settings > Appearance > Skins, the skin you're using has a glowing ring in its own colours and a green checkmark.

**Changed**

- **Four skins are gone.** POS Club, Solarized Dark, Frosty Christmas and Frosty Christmas Night made room for the new ones. If you used one of them, you now have MCC Black, or MCC Light if you had the light Christmas skin.

**Fixed**

- **Names are easy to read on every skin.** Black, white and very dark or pale names are now matched to the real background of your skin, also in the @ list. 7TV name paints get a thin outline where they would blend into the background.
- **Skins no longer jump around.** In a narrow Settings window, the skin buttons moved up and down when you pointed at their edge.

## 0.8.7

**New**

- **One row per gift bomb.** When someone gifts several subs or memberships, Events now shows one row instead of the bomb plus a row for every gift. Open it to see who got each one, next to the details. This works on Twitch, YouTube and Kick, and for gifts reported by StreamElements and Streamlabs, both live and in their 30-day history. Gift bombs you already have in Events are tidied up the same way.
- **Rosé Pine Dawn skin.** The light version of Rosé Pine: a soft cream window, ink-coloured text, iris first and pine second, like the dark Rosé Pine skin. Find it in Settings > Appearance > Skins.

**Fixed**

- **No more double events.** Twitch follows showed up twice: once live and once from the follower list Twitch sends when the app starts. "Stream went live" and "Stream went offline" could also show two or three times. Each one shows once now, and the doubles already in Events are gone.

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
