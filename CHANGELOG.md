# Changelog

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

## 0.8.4

**Changed**

- **The open tab follows your skin.** The turning, glowing rainbow frame around the open tab is gone. The tab is now filled with your skin's main colour, with no outline and no movement.
- **A calmer line under the tabs.** It's now one dim, 1-pixel line in your platforms' colours, without the glow and the flashes. A short, faint light still passes about every 10 seconds, and goes back and forth while the app connects. If a platform drops, its part still turns red. The switch is called **Line Under the Tabs** now (Settings > Appearance > Window).
- **New installs start a little see-through and calmer.** Window Opacity starts at 95% and Light Around the Window starts off. Nothing changes if you already use the app, and both are in Settings > Appearance > Window.
- **The Microsoft Store is the main download.** Download links now open the app in the Microsoft Store, where Windows shows no warning. The portable exe stays on every release page and keeps updating itself.

**Fixed**

- **The window outline is one pixel again.** Windows 11 draws its own grey line around every window, right next to the app's, so the outline looked twice as thick. The Windows one is now off.

## 0.8.3

**New**

- **Saved messages.** A new speech bubble button next to the message box keeps the messages you send all the time, like your Discord link, your rules or a thank-you. Click one (or press 1 to 9) to put it in the box, or hold Shift to send it at once without losing what you were typing. Search them, edit or delete them, save what's in the box with one click, and drag them into any order (or Alt+Up and Alt+Down). They're part of the settings backup.
- **On the Microsoft Store.** MultichatControl can now be installed from the [Microsoft Store](https://apps.microsoft.com/detail/9P44D18BMHPX). It's the same app, signed by Microsoft, so Windows shows no warning, and the Store keeps it up to date. The portable exe stays, and works as before.
- **Checksums on every release.** Release pages now show the exe's SHA-256 and how to check it, with a `SHA256SUMS.txt` next to the download.

**Changed**

- **A tidier bottom row.** Stream status on the left, the clock and the support buttons on the right, all in one bar that adapts to narrow windows. The menu button next to the message box is gone, because everything in it already had its own button.
- **YouTube's viewers stand on their own.** The viewer number at the top no longer adds YouTube's viewers to the other platforms'. Point at it to see every platform, YouTube included. YouTube's rules don't allow mixing its numbers with others.
- **Logging out of YouTube cleans up.** The YouTube chat and events saved on your PC are deleted right away, instead of after 30 days. Nothing changes on YouTube itself.
- **The privacy policy is linked before the YouTube login**, next to YouTube's terms.

**Fixed**

- **YouTube replies reach the right person.** YouTube has no real replies for apps, so a reply used to arrive as a plain message. It now starts with the person's @name, and YouTube highlights it for them.

## 0.8.2

**New**

- **Search your chat.** A magnifier next to the Users button (or Ctrl+F) opens a search bar under the tabs. It searches this stream and your last 5 saved streams as you type, ignoring upper and lower case. Every word has to be in the message or the name, and `from:name` finds what one person wrote. Platform filters narrow it down, matches are highlighted, and results show as chat rows grouped by stream. Click one and chat jumps right to it with the message flashing, loading the older stream by itself if needed, and switching to All if it's on another platform. Ignored chatters and events you keep out of chat stay out of the results. Esc closes it.
- **Back up your settings.** Settings > App > Backup saves your skin, fonts, window look, chat and event choices, pop-ups, celebrations, OBS, Streamer.bot and Speaker.bot settings and the people you ignore or highlight to one small file, and loads it back on this PC or another one. Loading asks first. Logins, connected accounts and the chat history switch are never in a backup. Backups from older or newer versions work too: anything a version doesn't know is skipped.

**Changed**

- **Signed updates.** Every release now carries a signature made with the app's own release key, which never goes near GitHub. From this version on, the app only installs an update whose signature checks out, on top of GitHub's checksum, so a fake update can't get in even through the GitHub account. The download page and the update banner work as before.

## 0.8.1

**New**

- **Twitch Piñatas, right on top of chat.** Twitch's new Piñatas show at the top of chat the way twitch.tv draws them: the same cardboard goat on its rope, the teal, yellow and orange bar as it cracks, the timer and the time each contribution adds. Every sub, gift and Bits cheer swings at it and the goat swings back as hard as it was hit (swung, whacked, SLAMMED, SMASHED). When it breaks you see the burst, who landed the final swing, how many people swung together and what fell out, with your channel's Piñata emote (or Twitch's FeelingGoated) for everyone for 24 hours. When time runs out it shows "Time's up" and GloatGoat, the emote the swingers get. The Hype Train and pinned message bars step aside while it's up, and the event pop-ups sit right under the goat's hooves. The goat, its cracks and the break are Twitch's own pictures, loaded from Twitch like emotes are.
- **Mythic Trains.** Twitch's Mythic Hype Trains now show as Mythic Train, with their own colours.

**Fixed**

- **A Piñata no longer shows as a Hype Train.** Twitch runs Piñatas as a kind of Hype Train, so before this version one could show up as a Hype Train bar with level-up cards.

## 0.7.6

**New**

- **Twitch AutoMod notices, like on Twitch.** When AutoMod holds a chatter's message, the held row now shows Twitch's own notice under it: "Hey! Your message is being checked by mods and has not been sent." When you or a mod allows it, the notice changes to "Mods have allowed your message. Happy chatting!", and a denied message shows "Mods have removed your message." Allow and Deny work as before.
- **A new About page.** My Story has a header card, a neofetch-style terminal, a timeline of the app's versions and links to my channels. Free & Open shows the numbers (free, no trackers, no servers, MIT licence, one small file) and where your data lives. In Memory has a candle for each of my parents.

## 0.7.4

**New**

- **Banknotes for every support service.** Settings > Events & Alerts > Animations > Tips now has a switch per service: StreamElements, Streamlabs, Buy Me a Coffee and Fourthwall. Coffees bought on Buy Me a Coffee and donations to your Fourthwall shop rain banknotes too, with the same Length and Smallest Tip as the others. Shop sales, merch orders, gifts and memberships never rain. Your old Tips setting carries over to every service.
- **Reply from the hover bar on every message.** The reply arrow that shows when you point at a message is now there on messages from your earlier streams too, just like right-click > Reply.

**Changed**

- **Tips and TikTok are two sections.** Events & Alerts now has **Tips and Supporters** (one switch for StreamElements, Streamlabs, Buy Me a Coffee and Fourthwall cards in chat) and **TikTok LIVE** (Follows, Subscriptions and Gifts). Buy Me a Coffee memberships and Fourthwall gifts, memberships and sign-ups used to follow the TikTok switches by mistake; they now follow Tips and Supporters, and the TikTok switches only touch TikTok.
- **Only what you use.** The Tips and Supporters section, each service's banknote switch and the TikTok LIVE section only show once that service is logged in (or TikTok is set up), and Settings search leaves them out until then. Your choices are kept while they're hidden.
- **A tidier Alerts & Donations card.** Reconnect and Log out are small round icon buttons, blue and red, with a tooltip. On a narrow window the service picker and the status line are centred in the card, with the buttons on the right.
- **Faster builds.** Building the app from source now uses every processor core, including the last optimisation step. The download is about the same size.

## 0.7.3

**New**

- **Rounded Corners, your way.** Settings > Appearance > Window > Rounded Corners: a slider from 0% (square) to 100% (fully rounded). It rounds everything at once, the window itself, cards, buttons, the message box, pop-ups, menus, Settings, switches and the minimize, maximize and close buttons, and pill shapes grow smoothly instead of jumping. Windows draws the window's own corners in three steps: square at 0%, small from 1%, round from 50%. The glowing 1px edge and the light circling it follow the curve, and a maximized window is always square, like any window in Windows 11. The wobbly window bends with the same corners.

**Changed**

- **Square by default.** The whole app now has clean square corners, window included. Real circles (status dots, avatars, logos, the moon and stars) stay round. Anyone who liked the old look can bring it back with Rounded Corners at 100%.
- **Fresh under the hood.** Every building block is on its newest version: Tauri 2.13, Rust 1.100, Vite 8.4, React 19.3, TypeScript 7 and all the Rust libraries for web requests, WebSockets and YouTube's chat stream. Every connection now uses aws-lc-rs, the encryption library the Rust world has moved to (the old one is deprecated and has no post-quantum support). The download is about half a megabyte bigger for it.

## 0.7.2

**New**

- **Fourthwall, live in chat.** Settings > Connections > Fourthwall: click Log in, sign in to your shop as its owner in the window that opens, and it closes by itself. The app uses your shop's own API login (from Fourthwall's Settings > For developers, created there if your shop has none yet), keeps it encrypted on this PC and only sends it to Fourthwall. Donations, merch orders, order updates (in production, shipped, delivered, cancelled), memberships (new members, tier changes, memberships ending), newsletter sign-ups, new and changed products and the thank-yous you send show up in chat and Recent events a few seconds after they happen. Gift purchases and gift draws come too when your shop has a webhook that includes them, like the one Streamer.bot uses; Fourthwall only shares those through a webhook, and the app never creates or changes webhooks. Fourthwall's "send test" events show up as TEST alerts. Buyers' emails, real names and addresses are never shown, only the name they chose at checkout, or "Someone". The first login lists only the last 30 days. Settings explains all of this before you log in.
- **See the merch they bought.** Merch orders (Fourthwall, StreamElements and Streamlabs merch, Buy Me a Coffee shop extras) now say MERCH instead of TIP. Fourthwall orders show a small picture of each item in the colour they picked, with its name in bold, the colour and size, and how many. Orders with several items list the first three, then the rest by name.
- **Up arrow remembers everything.** Up in the message box brings back anything you sent this session: messages and commands of any kind, even ones that failed or had nowhere to go, so a typo is one key away from fixed. Up to 1000 per session; gone when the app closes.

**Changed**

- **Animated skins say what moves.** Animate Skin now describes the skin you're on: snow, lights, the Santa hat and the sleigh for Frosty Christmas, clouds and stars for Tokyo Moonlight.

**Fixed**

- **Updates restart the app on their own again.** After "Update now" the new version could start while the old one was still closing, see it, and quit, so nothing came back. The new version now waits for the old one to close first. This already works for the update to 0.7.2.
- **No white or empty window at launch.** The window used to appear before the app was drawn: a white frame, then a still background for a moment. It now appears once the first screen is ready.
- **Power-ups and doubles.** A custom Power-up whose price Twitch doesn't say no longer swallows a real cheer from the same viewer, its StreamElements or Streamlabs copy is caught, and a service event replaced by the platform's own stays gone after a restart.
- **Status pill.** The platform logos stay when Show Channel Stats is off (only the numbers go), and the clock's dots no longer fade with Windows set to reduce animations.
- **Alerts & Donations card.** On a narrow window the status and the Reconnect / Log out buttons move to a second line instead of sticking out of the card.
- **Skins for people who never changed a setting.** Someone from before 0.7.0 without a settings file keeps the Catppuccin Mocha look instead of switching to Tokyo Moonlight.

## 0.7.0

**New**

- **One status pill under the message box.** The follower and sub counts left the title bar, and the streaming app's strip under the message box became one small pill between the support icons and the clock. At rest it shows your streaming app's logo with the LIVE timer (or a green dot when connected but not live), REC while recording, and the logos of the connected platforms. When frames start dropping, the pill shows it in orange or red without hovering. Point at it for a card with every connected platform's followers and subs (Twitch, YouTube, Kick and TikTok, in a table that lines up whatever the numbers), plus the stream's bitrate, dropped frames, FPS, CPU and the 60-second graph. Click for the full stats, as before. Before the streaming app connects, the pill shows a grey dot and a click opens its settings. Without a streaming app it shows each platform's follower count. "Show Channel Stats" in Settings still turns the channel numbers off.
- **A new clock.** The watch face is replaced by a braille cell after npm's terminal spinner: 8 dots light up one by one around the cell over each minute, one every 7.5 seconds, while the next one pulses softly. Every digit that changes rolls up into place like an odometer. AM/PM is now the same size as the time. With Windows set to reduce animations, nothing moves.
- **A switch for the light around the window.** Settings > Window > Light Around the Window turns the light that circles the window edge on or off. The connection line got a clearer name too: Glowing Line Under the Tabs.

**Changed**

- **Tokyo Moonlight is the new default skin** for new installs: a black sky fading into Twitch purple, with a moon and drifting clouds. Everyone already using the app keeps the skin they have.

**Fixed**

- **Twitch Power-ups show once.** A custom Power-up paid with Bits also arrives from Twitch as a Bits event, so Events showed "cheered" right next to "used Mute me". The app now pairs them (same viewer and amount, either order) and keeps only the Power-up. Twitch's built-in Power-ups were already single.
- **No doubles from StreamElements or Streamlabs.** When Twitch, YouTube, Kick or TikTok already reported an event, the same event from StreamElements or Streamlabs is left out, on every platform: subs, gifts, cheers, raids, Hype Trains, and Power-ups, which the services report as plain cheers. If a service happens to be first, the platform's own version takes its place in the list without popping up a second time. Doubles already saved are removed when the app starts and stay gone when the services reload their 30-day history.

## 0.6.5

**New**

- **Tag someone with @.** Typing @ in the message box opens a list of the people who chatted most recently in your Twitch, YouTube and Kick chats, plus Twitch's own list of who's in chat, each with their platform's icon. Keep typing to narrow it down (it matches the start of a name, like Twitch), pick someone with the arrow keys and Enter or Tab, or with a click. Each platform gets the name it highlights: the Twitch login name, the Kick username or the YouTube @handle. A tagged message goes only to that person's platform, whatever the platform buttons say, and a line above the message box shows where it's going. Delete the tag and the message goes back to your usual platforms. TikTok is read-only, so its chatters aren't in the list.
- **A light circles the window edge.** A short light travels around the 1px window edge, one lap every 7 seconds, over the same purple-to-blue gradient, now a little dimmer. It's the same in every skin, costs next to nothing (the graphics card moves it without redrawing the window), and stays off when Windows is set to reduce animations.

**Changed**

- **Updates show up within minutes.** The app now checks GitHub for a new version every 5 minutes instead of every 6 hours. That's 12 small requests an hour, well under GitHub's limit, and an unchanged list comes back empty. Background checks no longer flash "Checking…", and a failed background check no longer hides an update that was already found.

**Fixed**

- **Deleted messages show as deleted right away, on every platform.** Deleting a message, or timing out or banning someone, didn't change the chat until something else redrew it, so the message stayed visible. The app now shows [message deleted] at once, for Twitch, YouTube, Kick and TikTok alike.

## 0.6.4

**Changed**

- **Smarter YouTube chat connection.** A live test showed that YouTube ends every live chat connection about 10 seconds after it opens, busy or not, and every new connection costs 5 units of the app's shared daily YouTube quota. Nothing is lost between connections, so the app now reconnects at once while people are chatting (any message keeps it fast for a minute) and, after a quiet minute, pauses a little longer between connections, 2 to 5 seconds. Chat stays instant during conversations, the first message after a quiet spell can take up to 5 seconds, and a quiet stream uses about a third less quota.
- **The app finds your YouTube stream in seconds.** With OBS, Streamlabs Desktop or Meld connected, the moment they report that you went live, the app looks for your YouTube stream right away (three quick checks 20 seconds apart). Otherwise it checks every 3 minutes instead of every 90 seconds, which halves the quota used while you're offline.
- **Clearer YouTube diagnostics in app.log**: how each live chat connection ended, how long YouTube held it and how many messages it carried.

**Fixed**

- **Restarting a YouTube stream.** When you stopped a stream and started a new one, YouTube didn't always tell the app that the old chat had ended, and the app kept following the old, finished chat, so new messages never showed. The app now checks that it follows the active broadcast every 5 minutes and as soon as your streaming app goes live, and switches to the new stream.
- **Moderation reaches the chat history.** Timing out or banning someone now also removes their earlier messages from the chat history the app shows again after a restart, on every platform, not only from the messages received since.

## 0.6.3

**Fixed**

- **YouTube moderation shows in the app at once.** Deleting a YouTube message, or timing out or banning a chatter, only changed the app's chat once YouTube reported it back through the live chat, which could take a while or not happen at all (a deleted message could stay visible). The app now clears the message, or all of that chatter's messages, as soon as YouTube accepts the action.

**Changed**

- **YouTube data is kept for 30 days at most.** YouTube's API rules allow keeping chat and events from YouTube for up to 30 days. Saved chat history and the Events list now delete YouTube messages and events older than that, when the app starts and whenever a new stream begins. Twitch, Kick and TikTok history is unchanged. The privacy policy says so too.
- **The YouTube login shows YouTube's Terms of Service.** The YouTube row in Settings, the welcome card and the note before Google's login page say that logging in means agreeing to the YouTube Terms of Service, with links to them and to the Google Privacy Policy.
- **The app is called MultichatControl everywhere**, the same name Google shows when you log in to YouTube: title bar, window title, tray, About and the login page. The program file keeps its name, so updating works as before. An OBS Window Capture of the app may need the MultichatControl window picked again once. The text the app sends to Streamer.bot (`triggeredBy`) is unchanged, so your Streamer.bot actions keep working.
- **The YouTube quota count in the log is closer to the truth.** The app writes how much of YouTube's daily quota it used to app.log every 30 minutes. It now also counts the live chat connection, which YouTube reopens after every batch of messages and which turned out to cost the most.

## 0.6.2

**New**

- **7TV name paints and badges.** Chatters who picked a 7TV paint show it on their name: gradients, glows and animated pictures, in chat and on their user card (hover the name to see the paint's name). Their 7TV badge (subscriber months, event badges and so on) sits next to their Twitch or Kick badges. Works for Twitch and Kick, and follows the 7TV switch in Settings → Chat → Emotes. The app asks 7TV about each chatter once per session, many at a time, and loads the list of paints and badges once.
- **Tokyo Moonlight skin.** Tokyo Night Day's purple and blue after dark, on a sky that fades from black into Twitch purple, with a glowing moon, slow drifting clouds (some pass in front of the moon) and twinkling stars. Animate Skin keeps it still, and it pauses while the app is minimized.
- **User cards show 25 messages at a time**, with **Show more** and **Show all** at the bottom. Searching starts again from the first 25 matches.
- **Skins are sorted A to Z** in Settings, dark and light.

**Fixed**

- **Names are readable on every skin.** A name too dark for a dark skin (black, dark blue, dark red) or too pale for a light one (white, yellow, light green) is lightened or darkened just enough, keeping its colour. This covers chat, user cards, Users in Chat and the name preview in Settings, and your own custom and role colours. Light skins no longer darken every name on top of that.
- **User cards always open with room to read.** Opened near the bottom of the chat, a card used to squeeze into the space left below the click. It now slides up instead, can use the whole window height, adjusts while its details load, and follows the window when you resize it.
- **OBS Window Capture shows the app live.** On the default Automatic capture method, OBS only used its modern capture for apps it recognises and fell back to an old method that froze on an earlier picture of this app, so Settings and other changes never showed on stream. The window now identifies itself the way OBS expects, so Automatic picks the modern capture. An existing capture source may need the Multichat Control window picked again once.

**Changed**

- The privacy policy now says that, while 7TV is on, the public Twitch or Kick user ID of each chatter is sent to 7TV to show their paint and badge.
- Small code cleanup: unused styles removed.

## 0.6.0

**New**

- **Speaker.bot.** Turn it on in Settings → Connections → Speaker.bot to hear chat and events read aloud by Speaker.bot, with the voice alias you pick and its bad word filter. **Read chat aloud** reads every new message (not past streams, held or flagged messages, your own messages or `!` commands) and **Read events aloud** reads follows, subs, gifts, Bits, tips, raids, redemptions and Power-ups with the supporter's message; both are off by default, so nothing is read twice if Speaker.bot already reads your chat itself. Type `/tts` and a message to say it, or `/tts stop`, `pause`, `resume`, `clear`, `on`, `off`, `events on/off` and `mode all/command` to control it. Chat messages get a **Read aloud** button and menu item. The app finds Speaker.bot by itself on its usual port (7580, or 7680 as its docs say) and remembers it; it shows in the Connections bar with its status and a Reconnect button. Its password, if you set one, is stored encrypted like the others. New to Speaker.bot? Nutty's video guide shows how to set it up: https://www.youtube.com/watch?v=REUywl6zsv8
- **New event pop-ups.** A rounded card the width of the chat slides down from the top edge and back up when it goes, and a line of light in the platform's colour runs once around its border as it lands (twice for big moments).
- **A new app icon, The Nameless.** A hood that is also a speech bubble, with two eyes glowing out of the dark. Round, with no background tile, and drawn at every size Windows uses so it stays sharp even in the tray.
- **A live clock icon.** The clock under the message box shows a small watch face with the real hour and minute, and a gradient ring in the skin's colours that fills up over each minute. It never moves the time beside it.

**Fixed**

- **Christmas skins: the snow pile no longer covers the last chat message.** The drift along the bottom of the chat is gone in Frosty Christmas and Frosty Christmas Night.
- **Christmas skins: calmer lights.** Fewer, smaller bulbs on a thinner wire, each twinkling softly on its own instead of a bright chasing wave. They twinkle even with Animate Skin off, and pause only while the app is minimized.
- **Christmas skins: the Santa hat** is tilted and moved so it sits properly on the new icon.
- **New Speaker.bot or icon changes reach a dev build** without a `cargo clean`: the build now watches the icon files.

**Changed**

- The pop-up settings and search now say where pop-ups really appear (the top of the chat).
- The privacy policy lists Streamer.bot and Speaker.bot, which only talk to apps on your own computer.

## 0.5.6

**New**

- **Frosty Christmas Night skin.** The black version of Frosty Christmas: the same falling snowflakes, twinkling lights, animated Santa hat, frost, snowdrifts, sleigh and sub/gift sparkles, on a midnight-blue window with red and pine-green glows. The frost in the corners is softer so it never covers the title bar or the message box.
- **Everforest Dark skin.** Soft forest greens and cream text on a warm dark window, after Everforest by sainnhe; the dark partner of Everforest Light.
- **Nord Light skin.** Nord's snow-white window, dark Polar Night text and frost-blue accents, after Nord by Arctic Ice Studio.

**Fixed**

- **The user-data folder no longer grows to hundreds of MB.** The browser parts the app uses for website logins kept a page cache and a script cache that could reach 600 MB or more, and a `session` folder left by the old Electron version stayed behind (over 100 MB). The app now clears these at every start, before any window opens, and keeps the page cache under 50 MB while it runs. Cookies, site storage, logins, settings, events and chat history are never touched. If a file is still in use (right after an update, while the old copy closes) it waits a moment, skips what's locked and finishes on the next start.

**Changed**

- The Myst Bourne and Butterfly skins were removed. If you used one of them, the app switches to Catppuccin Mocha.

## 0.5.5

**New**

- **A new Settings.** The pages are tabs along the top: Connections, Appearance, Chat, Events & Alerts, App and About. Each tab shows how many of its settings differ from a fresh install.
- **Search in Settings.** Type in the search box to find any setting on any page. Click a result (or press Enter for the first one) to go straight to it; the section glows for a moment. Esc clears the search.
- **Less scrolling.** Sections sit side by side when the window is wide, and the two big ones (Chat → Platforms and Events & Alerts → Animations) lay out their own parts in columns. On a narrow window everything stacks and the tab row scrolls, always keeping the open tab in view.
- **Events & Alerts page.** Event pop-ups, the celebrations over chat, and the cards for tips and TikTok moved here from the Chat page.
- **About in chapters.** My Story, Free & Open, Support and In Memory as small tabs under the main ones.
- **Frosty Christmas skin.** A light skin with a winter-sky window, snowflakes falling behind the chat, a string of twinkling Christmas lights along the top, an animated Santa hat on the app icon, frost in the corners and snow piling up above the message box. Every few minutes Santa's sleigh flies across the top, and new subs and gifts get a burst of red and gold sparkles.
- **Animate Skin switch** in Settings → Appearance for skins with animation. Off keeps the decorations still. The animation also pauses while the app is minimized, and stays still if Windows is set to reduce motion.

**Fixed**

- With Twitch Enhanced Broadcasting (several qualities sent at once), the LIVE time under the message box ran several times too fast, because OBS counts the frames of every quality. It now counts the real time you have been live. When the app connects to a stream that's already running, the time appears after about 3 seconds.

**Changed**

- Versions 0.1.x can no longer update themselves. Releases now contain only the portable exe.

## 0.5.3

**New**

- **Celebrations over chat.** A Twitch follow fires confetti from both bottom corners of the window; it opens into a big cloud and floats down. A cheer rains Bits, a gift bomb rains gift boxes, and a StreamElements or Streamlabs tip rains banknotes with the tip's currency sign down over chat. They play one at a time, in the order the events came in.
- **Animation settings.** Settings → Chat → Animations: each animation on or off, how long it lasts, and the smallest cheer, gift bomb or tip that sets it off. All on by default.
- **Drops stay behind the banners.** While a raid, Hype Train or pinned message is showing, the falling pieces pass behind it.
- **A welcome card for new installs.** The app opens on the chat with a card to log in to Twitch, YouTube, Kick and TikTok, instead of opening Settings over everything. Bring it back from Settings → App → Welcome.
- **Settings over your chat.** Settings is a card on top of the chat, which stays visible around it. Back to chat button, click the chat to close it, and it can be resized from any edge or corner (it remembers the size; double-click an edge to fill the window).

**Fixed**

- The window edges and corners are much easier to grab to resize the app.
- Nothing pops up on top of a new user's first screen: What's New and the OBS tip wait until the welcome card is done.

## 0.5.2

**Fixed**

- Drop-down menus open again after a WebView2 update had left them blank.

## 0.5.1

**New**

- Official StreamElements and Streamlabs logos on their events.
- The Connections menu lists only what's connected or has a problem; services still waiting sit behind a "+N waiting" bar.
- A thinner frame around the open tab.

## 0.5.0

**New**

- **StreamElements and Streamlabs.** Pick yours in Settings → Connections → Alerts & Donations and click Log in. A window opens on the service's own website; sign in to your own account (one click with Login with Twitch) and the window closes by itself once everything works. Your last 30 days of tips, subs, gifts, cheers, raids and follows show up in Events, and new alerts arrive live. Nothing goes through anyone else's account or server.
- **The platforms stay first.** A sub, gift or cheer that Twitch, YouTube or Kick already reported is not listed twice. StreamElements and Streamlabs add what only they know (tips, merch, charity) and anything that happened while the app was closed, quietly, as past events.
- **Gift bombs in one line.** A gift bomb is one entry showing how many and which tier, like "5x Tier 1" (Kick: "5x Sub", YouTube: the membership level), on every platform. The single gifts inside it are folded into it.
- **Up arrow history.** Press Up in the message box to bring back what you sent earlier, Down to go forward again. Messages and commands, every platform you can type in, for the current session only.
- **A frame for the open tab.** The tab you're reading sits in a rounded frame whose colours keep circling round it, and it glides over when you switch tabs.
- **A colourful comet.** The comet on the connection line carries the colours of your connected chat platforms and fades into white.
- **Your streaming app, by name.** While no streaming app is connected, the bar under the message box says "Waiting for your streaming app…" and takes turns showing the OBS, Streamlabs Desktop and Meld Studio logos. Once one connects it shows the app and its version with a green check, like "OBS Studio 33.0.3".
- **A smaller Connections menu** with each service's official logo and its status under its name. The status button matches its width, and the tab bar squeezes itself (status button first, then tab names) so nothing goes off screen however many platforms are connected.
- **Official logos in Settings** for StreamElements, Streamlabs, Streamer.bot and your streaming app.
- **New skin: Carbonfox**, a graphite-black dark skin from the Nightfox family.
- **Catppuccin Mocha is the default skin for new installs.** Your current skin stays as it is.

**Fixed**

- Test alerts are never kept: a StreamElements test that turned up in the past 30 days could be saved as a real event.
- The Streamlabs Desktop setup steps point to its new place: Settings → Mobile → Third Party Connections → Allow third party connections.
- The comet no longer reaches past the edge of the window.

## 0.4.2

**Fixed**

- **Rewards & Power-ups no longer flickers.** After a recent WebView2 update, pointing at the rewards made the panel flicker and could leave it blank. The app now keeps the panel and the chat from drawing over each other.
- **The panel's popover stays in place.** Twitch's page could push the rewards popover out of position when it redrew. It now stays at the top of the panel on its own.
- **Opacity back to 100% is fully opaque again right away.** Before, the window only stopped being see-through after a restart.

## 0.4.1

**New**

- **Reply, copy and quick actions.** Point at a Twitch, YouTube or Kick message for Reply, Copy and a menu with Pin, the user card, Twitch's viewer card, a 60 second timeout, Ban, Ignore, Highlight and Delete. Ban needs a second click while Confirm big actions is on.
- **Ignore and highlight people.** Ignored chatters' messages leave chat (their events stay); highlighted ones stand out in gold. Both lists are in Settings → Chat → Ignored and Highlighted.
- **Chat settings per platform.** Settings → Chat → Platforms has username colours for Twitch, YouTube and Kick (their own, platform colour, random per person, or one colour), colours per role, Show GIFs and Show Pronouns for Twitch, and a Chat and an Events tab switch for every kind of event.
- **The Events tab, its pop-ups and its badge follow those switches.** Hidden events are still recorded and come back when switched on again.
- **A shorter Chat settings page** with sections that fold open and closed.
- **Two new skins:** Solarized Dark and Tokyo Night Day.
- **YouTube quota report** in app.log every 30 minutes and when the quota runs out.

**Fixed**

- Kick no longer drops for a few seconds every 45 minutes while its login renews.
- A Buy Me a Coffee server hiccup no longer shows as a disconnect, and no longer deletes the saved token.
- The Events badge no longer counts events hidden by the Events tab's filters.

## 0.3.5

**New**

- **Live stream graph.** Point at the stream stats under the message box for a graph of the last 60 seconds, updated every second like a system monitor. Switch between bitrate, FPS, CPU and dropped frames. Clicking still opens the full stats, now with the graph beside them.
- **Streamlabs Desktop (SLOBS) and Meld Studio.** Stream stats work with OBS Studio, Streamlabs Desktop or Meld Studio. Pick yours in Settings → Connections → Streaming app; each has its own setup steps. Streamlabs shares CPU, FPS, bitrate and dropped frames. Meld only shares whether you're live or recording.
- **The app's icon goes live with you.** OBS's logo spins, SLOBS hops and Meld wobbles with a ripple of light, from the moment the stream starts until it stops.
- **Stats every second.** OBS is read once a second instead of every two, for a smoother graph.
- **Wall of Supporters.** The Support page thanks everyone who supported the project, biggest first, with their picture and a top-supporter crown. It updates on its own from Buy Me a Coffee, and names and messages go through a word filter (English and Italian). Private supports show as anonymous.
- **Confetti.** Point at the Support the project button.
- **A smaller skin picker.** Skins are compact chips split into dark and light, with a big preview of the one you point at.

**Fixed**

- Subs, gifts, Bits, Super Chats, Power-ups, Hype Trains, raids and follows in chat used one colour per event type. They now use the official colour of their platform (purple for Twitch, red for YouTube, green for Kick), badges included. Tips and memberships from Buy Me a Coffee, Streamlabs and StreamElements keep their service's colour, including the MEM badge.

## 0.3.3

**Fixed**

- Switching from a light skin (Butterfly, Catppuccin Latte, Everforest Light) back to a dark one left menus, cards and panels white. Dark skins get their dark fills back now.

## 0.3.2

**New**

- **Three light skins: Butterfly, Catppuccin Latte and Everforest Light.** Dark text on a pale window, for bright rooms and daytime streams. Menus, cards and pop-ups switch to light fills to match.
- **Sweet is the default skin for new installs.** Anyone upgrading keeps the skin they have, POS Club included.
- **Calmer event pop-ups.** One at a time at the top of chat, below the raid bar, Hype Train and pinned message. Repeats of the same event join one card ("Sam and 5 others" ×6, with every name on hover). Cheers of 1,000 Bits or more and other big events stay 1.5 times as long. Pop-ups wait, timer paused, while Events, Users, Settings or a menu is open over chat.
- **Resub months at a glance.** Resubs and memberships show their months on the pop-up (SUB ×14), and Recent events shows the months and streak on the row, with years and months in the details.
- **TIP badges with the service's logo.** Donations and Super Chats show TIP next to the logo of what the money came through: StreamElements, Streamlabs, Buy Me a Coffee, or the platform. YouTube and Buy Me a Coffee memberships get a MEM badge.
- **Channel points badge** is now an animated coin instead of a die.
- **YouTube login, explained first.** Before Google's sign-in page opens, a short note explains Google's "Google hasn't verified this app" warning: why it appears, what the app really does with the permission (live chat only), that the login stays encrypted on your PC, and exactly where to click. Tick "Don't show this again" to skip it next time.
- **Twitch's built-in Power-ups look like they do on Twitch.** **Message Effects** draw an animated RGB outline around the message. **Gigantify an Emote** pops the emote in big. **On-Screen Celebration** cards get a confetti shimmer. **Highlight My Message** and **Send a Message in Sub-Only Mode** show the message once, without an extra "redeemed" card in chat (the redemption stays in Events). Emote-unlock rewards say which emote was unlocked.
- **Support the project.** A small, optional Buy Me a Coffee button under the message box and on the Support page.

**Changed**

- **Clearer source code comments.** Comments across the whole codebase were rewritten to be shorter and easier to follow for anyone who wants to contribute.

**Fixed**

- Tips from StreamElements, Streamlabs and Buy Me a Coffee only showed under All and one platform tab. They show on every tab now, with their own logo instead of a platform's.
- Buy Me a Coffee messages showed HTML from Buy Me a Coffee, like "<br>" followed by the supporter's name. They now read as plain text, including tips already in Recent events and chat history.
- Event pop-ups could sit on top of the raid bar or Hype Train banner, or run their timer behind an open panel.

## 0.3.1

**New**

- **Event pop-ups.** New subs, gifts, cheers, raids, follows, redemptions and donations rise out of the message box with the same look as their chat card, stay for the time you pick (2 to 30 seconds, 6 by default), then slide back down. Hover one to keep it open, click it to close it. They follow the Events drop-down's platform and type filters. Settings → Chat → Event Pop-ups.
- **Supporter messages always show.** The message that comes with a resub, cheer, Super Chat or tip is shown in chat, in the pop-up and in the Events drop-down, without opening the event.
- **Buy Me a Coffee.** Tips, memberships and shop sales (Extras) from your Buy Me a Coffee page show up live in chat and in Recent events, with Buy Me a Coffee's logo. Connect it in Settings → Connections: click **Connect**, create a read-only token on the page that opens, and paste it. It works on its own, next to Streamlabs or StreamElements.
- **Every month counts.** When a member renews, the card says how many months they've supported you in total, even across memberships they cancelled and started again ("renewed their membership (10 months)"). Tips and renewals made while the app was closed are added to Recent events quietly, without filling chat. Private messages stay private.
- **Test alerts while offline.** Test triggers fired in Streamer.bot (follow, cheer, sub, gift, raid and redemption on Twitch, plus Kick and YouTube) and test alerts from StreamElements or Streamlabs show up with a **TEST** tag. They're never saved, so a restart clears them, and **Clear → Clear tests** removes them right away.

**Changed**

- **No more clip events.** New clips no longer show up in chat, in pop-ups or in Events, and the app no longer checks Twitch and Kick for them. Clip links people post in chat still get their preview card.
- **What's new** lists only what changed in the version you just got.

**Fixed**

- Things you did on your own channel, like gifting a sub, were tagged TEST. Only real test alerts get the tag now.

## 0.3.0

**New**

- **Wobbly window.** The window bends like jelly while you drag it by the title bar and settles when you let go, inspired by KDE Plasma's Wobbly Windows on Linux. It can be clicked, scrolled and typed in while it settles. Off by default; Settings → Appearance → Window, with an Intensity slider.
- **The window remembers where it was**: size, position, monitor and maximized state. If that monitor isn't connected, it opens on the main monitor.
- **Gift bombs, sub by sub.** The summary card ("gifted 5 subs to the community") is followed by one line per sub showing who received it.
- **Custom Power-ups show their name** instead of "a custom Power-up".
- **Animated badge icons** on events: a train for Hype Trains, a present for gifts, a die for channel points, a Bits gem for cheers, a flame for Power-ups and a heart for follows. They stay still when Windows is set to reduce motion.
- **Badges on the user card**: VIP, moderator, artist, subscriber and the event badge a viewer wears in chat, with their pictures.
- **Two new skins: Kanagawa and Sweet**, two favourites from the Linux community.
- **OBS tip.** A one-time note on how to connect OBS, for new installs and anyone who never set OBS up.

**Changed**

- **Twitch purple** for Twitch gifts, Power-ups and Hype Trains, and their badges.
- **Channel stats moved to the title bar**, and OBS stats moved under the message box, next to the clock. The clock and OBS stats now look just like the title-bar stats in every skin, and OBS's logo always leads the OBS stats.
- **OBS stats are on by default** for new installs. Streamer.bot stays off until you turn it on.
- **Nord and Gruvbox were removed.** Anyone using them goes back to POS Club.
- A thinner window edge, and capsules of one size without outlines.

## 0.2.7

**Fixed**

- The "Log in to Twitch again" notice stayed in chat after logging in again. It now fades out as soon as the new login has the permissions it asked for.

## 0.2.6

**New**

- **Held messages (Twitch AutoMod).** When AutoMod holds a message, it shows in chat with an amber highlight, the reason (AutoMod category and level, a blocked term, or a blocked link) and **Allow** / **Deny** buttons. Once anyone decides, here or on Twitch, the row says "Allowed by …", "Denied by …" or "Expired". Needs a fresh Twitch login (the app asks for it).
- **Suspicious users (Twitch).** Messages from users Twitch marks as suspicious or restricted get a red highlight with Twitch's reasons (likely ban evader, banned in channels that share ban info with you) and **Delete** / **Ban** buttons.
- **Spam warnings on every platform.** Messages that offer to sell followers or viewers and point to a site (also disguised as `site . com`) or ask to be messaged are marked "Looks like spam" on Twitch, Kick and YouTube, with **Delete** / **Ban**. The streamer, moderators and VIPs are never marked, and nothing is deleted on its own. Settings → Chat → Spam Warnings.
- **Video and clip previews.** YouTube videos, Shorts and lives, and Twitch, Kick and YouTube clips get a card under the message: picture, length, title, channel, who clipped it and views. Click to open. Settings → Chat → Link Previews.
- **New clips in chat.** When anyone clips your stream on Twitch or Kick, a card with the clip appears in chat and in Events. Settings → Chat → Events in Chat → New Clips.
- **The version** shows next to the app name in the title bar.

**Changed**

- **Follows** now show in chat by default on new installs. A choice you already made is kept.

**Fixed**

- The first messages and events after start-up could appear twice.

## 0.2.5

**New**

- **Streamer.bot.** Run any Streamer.bot action from the message box with `/sb Action name`; text after the name reaches the action as `rawInput`, `input0`, `input1`… The list of actions and chat commands follows Streamer.bot live: adding, renaming, turning off or deleting one there updates it here. Works with or without Streamer.bot's WebSocket password, which is stored encrypted on the PC. Set it up in Settings → Connections → Streamer.bot.
- **The / list** moved to the left of the message box, is split into Twitch, Multichat Control and Streamer.bot groups with their icons, and has a search box.
- **Channel stats** under the message box: followers and subscribers for Twitch and Kick, subscribers for YouTube, styled like the clock. Settings → App → Clock & Stats.
- **Myst Bourne**, a purple and white skin.
- **Popups close when you click outside them.**
- **What's new**: shown once after each update, with a Show me button for each feature.

**Changed**

- The app is now called just **Multichat Control** in its title bar, window and tray.
- **Streamlabs and StreamElements are paused** (marked Soon.. in Settings) until both approve the app.

## 0.2.3

**New**

- **Raid bar.** Start a raid with `/raid channel` or the Start raid action and a bar appears at the top of chat, like the one in OBS's Twitch chat: the channel's profile picture with a LIVE tag, the game they're playing, their viewers and stream title, and Twitch's 90-second countdown with a progress bar. It sits above the pinned message, which stays visible under it, and takes its colours from your skin.
- **Raid Now.** Send the raid without waiting for the countdown. It unlocks 10 seconds in, exactly like on Twitch. Twitch's API can't do this, so the app presses Twitch's own button on your chat page, kept open out of sight while the raid counts down. It needs the Twitch sign-in from Rewards & Power-ups. Also as `/raidnow`.
- **Cancel** is red in every skin, and the bar goes away by itself once Twitch sends the raid.

## 0.2.2

**New**

- **Messages that tag you are highlighted.** When a viewer writes `@yourname`, the message gets a band in the colour of its platform: purple for Twitch, red for YouTube, green for Kick. It uses the names of the accounts you're logged in with (Twitch login and display name, YouTube @handle and channel name, Kick username), ignores letter case, and never lights up for your own messages or for look-alikes like `@yourname_bot` or an email address.
- **A homepage and privacy policy** at [multichat.nonamefound.lol](https://multichat.nonamefound.lol/), explaining exactly what the app does with your YouTube data.

**Fixed**

- **YouTube login works for everyone.** Google only let approved test accounts log in, and showed everyone else "Access blocked". The app's Google project is now public, so any account can log in; Google shows an "unverified app" notice first (click Advanced, then Go to MultichatControl). Logins also no longer expire every 7 days. Thanks to **Zayso** for reporting it.
- **The X button works again when set to Minimize to tray.** After some window moves, such as resizing from the top edge, the window could stop hiding while every click on X still arrived. The app now checks that the window really hid (or showed), and corrects it when it didn't.
- If you click "Back to safety" on Google's notice, the app now explains how to continue instead of only saying the login was declined.

## 0.2.1

**New**

- **A clock** under the message box, on the right: your PC's time as hh:mm:ss AM/PM. Point at it to see the date. Its colours follow the skin. Turn it off in Settings → App → Clock.
- **OBS Studio's logo** in Connections and Settings
- **Donations** from Streamlabs and StreamElements show a gold coin with a dollar sign

**Fixed**

- The window's X button could stop responding after changing the skin or resizing. Closing now always finishes, and the app closes on its own within a few seconds if something holds it up.
- Opening Appearance no longer asks for permission to use the fonts on your computer
- Window opacity works again: since 0.2.0 the window turned solid as soon as it was maximized, restored or resized

## 0.2.0

**Rebuilt to be light.** The app moved from Electron to Tauri 2: it uses Microsoft Edge WebView2, which is part of Windows 10 and 11, instead of shipping its own Chromium.

- One 8 MB exe instead of a 150 MB zip, with nothing beside it but `user-data`
- Less memory while running
- Updating from 0.1 keeps your settings, logins, saved events and chat history, and removes the old version's files. The rewards panel asks you to sign in to Twitch once more.
- If WebView2 is ever missing, the app says so and offers Microsoft's installer

**New**

- **Every Twitch chat command** in the message box, suggested as you type: raids, pins, announcements, shoutouts, timeouts and bans, warnings, chat modes, shield mode, mods and VIPs, ads, markers, title and category, polls, predictions, colour, whispers and blocks
- **Pinned messages** at the top of chat, with Unpin; hidden while a Hype Train shows. Right-click a Twitch message to pin it.
- **8 skins**: POS Club, Dracula, Catppuccin Mocha, Tokyo Night, Nord, Gruvbox Dark, Rosé Pine and OLED Black. The window buttons, text and Twitch's rewards panel follow the skin; the window edge keeps its glow.
- **Settings in categories**: Connections, Appearance, Chat, App and About
- A fuller connection bar, with the progress written inside it
- "Close or keep in the tray?" is now asked inside the app

**Fixed**

- The rewards panel no longer goes blank or reloads in a loop
- Connection dots: green when connected or waiting for a stream, yellow only while connecting
- The OBS uptime no longer skips seconds
- Shoutouts that other channels give you no longer appear in Events
- The commands list opens above the message box and closes when you pick one

**Under the hood**

- Logins never reach the app's window: the Rust side keeps them and adds them to each request
- New project layout: `ui/`, `engine/`, `core/`, `shared/`, `assets/`, `proto/`, `docs/`, `scripts/`
