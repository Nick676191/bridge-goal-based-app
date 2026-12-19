# PYN app

The iPhone app, connected to PYN's Supabase database (stage 1 of the plan).

Everything is saved online, so it's there after you close the app and other
people see it: accounts, profiles and photos, goals with their photos and
video, follows, commits, encouragements, tips, updates, replies, stars,
notifications (the Activity tab) and direct messages.

On your phone only, until stage 3: blocked people and the notification
settings.

The fake-data prototype is commit `9e856fb`, if you ever want to look at it
again: `git checkout 9e856fb` (and `git checkout app-prototype` to come back).

## Set up the database (once)

1. In the Supabase dashboard, open your **pyn** project.
2. Go to **SQL Editor**, click **New query**, paste the whole of
   `supabase/migrations/20261105000000_stage1_accounts_and_goals.sql`, and click
   **Run**. It should say "Success. No rows returned". Then do the same with
   `supabase/migrations/20261106000000_grant_table_access.sql`, and then
   `supabase/migrations/20261120000000_stage2_activity_and_messages.sql`, and
   `supabase/migrations/20261211000000_group_chats_and_reactions.sql`, and
   `supabase/migrations/20261212000000_message_notifications.sql`, and
   `supabase/migrations/20261213000000_safety_blocks_reports_deletion.sql`,
   `supabase/migrations/20261214000000_word_filter.sql`, and
   `supabase/migrations/20261215000000_push_notifications.sql`, and
   `supabase/migrations/20261219000000_delete_posts.sql`. (The push file
   turns on two Supabase extensions, pg_net and pg_cron. If it says one isn't
   available, turn it on under **Database > Extensions** and run the file again.)
   (Run the files in that folder in order, oldest date first, each once.)
3. Go to **Authentication > Sign In / Providers**, open **Email**, turn off
   **Confirm email**, and save. While we're testing, this lets new accounts log
   in right away. Turn it back on before the beta; by then the app will handle
   the confirmation link.
4. Go to **Authentication > Emails**, open the **Reset Password** template, and
   replace its message with this, so the email contains a code to type into
   the app (instead of a link the app can't open yet):

   ```html
   <h2>Reset your PYN password</h2>
   <p>Your code is: <strong>{{ .Token }}</strong></p>
   <p>Enter it in the PYN app. It expires in one hour. If you didn't ask to
   reset your password, you can ignore this email.</p>
   ```

   Supabase's built-in email is for testing: it only delivers to the email
   addresses of people on your Supabase team, and only a few per hour. Before
   the beta, PYN needs its own email sender (Supabase calls it custom SMTP).

## Open it on your iPhone

You need a Mac (or any computer) and your iPhone on the same Wi-Fi.

1. Install Node.js (the LTS version) from https://nodejs.org if you don't have it.
   Check with `node -v` in Terminal.
2. Get the code and install its packages:

   ```sh
   git clone https://github.com/Nick676191/bridge-goal-based-app.git
   cd bridge-goal-based-app
   git checkout app-prototype
   cd app
   npm install
   ```

3. Start the development server:

   ```sh
   npx expo start
   ```

4. A QR code appears in Terminal. Open the iPhone **Camera**, point it at the
   code, and tap the banner. The app opens in Expo Go.

Leave Terminal running while you use the app. When you save a change to any
file in `src/`, the app on your phone reloads by itself.

If your phone can't connect (common on work or school Wi-Fi), stop the server
with Ctrl+C and run `npx expo start --tunnel` instead.

To see it in a browser instead, press `w` in the Terminal window after
`npx expo start`.

## Things to try

- **Log in > Forgot password?** emails you a code; enter it with a new
  password and you're logged in.
- **Create account** makes a real account. Then log out (Profile > the gear >
  Log out) and **Log in** again: your goals are still there.
- Make a second account (another email) to see two people at once: follow one
  from the other, and pull down on Home to load the newest posts.
- On any post: **Reply** (bottom left), **Commit** (the pen, center), and the
  **star** (bottom right), which turns into an arrow when you encourage.
- Open a goal: switch between **Tips** (left) and **Updates** (right). On a goal you haven't
  committed to, the Updates box asks you to commit first.
- Post an update with **Tag as a setback** on.
- Under any tip or update, tap **Reply** to answer it or the star to encourage it.
  Tips, updates and replies are limited to 300 characters.
- **Activity**: when you mark a goal achieved, people who committed are notified.
  You're also notified when someone reacts to your message, adds you to a group,
  or writes in a group you're in (one item per group until you open it).
- **Messages** (the speech bubbles at the top right of Home): your conversations,
  newest first, with a navy badge for unread ones. The pencil starts a new
  conversation: pick one person, or two or more for a group (you can name it).
  Every profile has a **Message** button.
- In a conversation, **press and hold a message** to react: heart, thumbs up,
  thumbs down, !!, ? or haha, or **+** for more emoji (or type any emoji). Tap
  a reaction under a message to add or take back yours.
- In a group, tap its name at the top for **Group details**: rename it, see who's
  in it, add people, or leave.
- **Share** (the paper plane at the top right of any post): send the goal to
  people you follow (it lands in your Messages with them), or tap **More options** for the iPhone share sheet
  (Messages, copy link, AirDrop). The message reads "Check out [name]'s goal
  that they posted on PYN. Follow along with their progress here: [link]".
  The link (`pyn://goal/...`) only opens on phones with the app installed for
  now; a web link comes before launch.
- On your own goal, use **Where does this goal stand?** under the post to mark it achieved or dropped.
- **Post** tab: watch the SMART Principles fill in as you type (tick Attainable
  and Relevant yourself), add up to 4 photos and one video (60 seconds max), and
  pick up to 3 categories (or tap **New category** if none fit).
- **Explore**: tap a category, or search for a goal or a person.
- **Profile > Edit profile**: tap the photo to add your own.
- **Profile**: tap **Followers** or **Following** to see the lists.
- **Report and block**: the **...** on someone's profile, on their goals, and on
  their tips, updates and replies; or press and hold their message and tap
  **Report message**. After reporting you can also block them. Blocking hides
  each of you from the other, unfollows both ways, and stops one-on-one
  messages. Unblock from Settings or their profile.
- **Settings > Delete account**: asks for your password, then deletes the
  account and everything in it.

## How the code is organized

```
app/
  src/
    app/             Every file here is a screen. Folder names become URLs.
      _layout.tsx    Root: loads fonts and shared state, sets up navigation
      (tabs)/        The five bottom tabs: index (Home), explore, post,
                     notifications (Activity), profile
      goal/[id].tsx  A goal's page; [id] means "any goal id"
      user/[username].tsx  Someone else's profile
      connections/[username].tsx  Followers and Following lists
      share/[id].tsx Share a goal in the app or through the share sheet
      messages/      The inbox (index), one conversation ([id]), new message,
                     group details (details/[id])
      welcome.tsx, onboarding.tsx (sign-up), login.tsx, forgot-password.tsx,
      settings.tsx, edit-profile.tsx
    components/      Pieces used on many screens (post card, action bar, buttons)
    data/
      types.ts       The shapes of users, goals, tips, updates
      api.ts         Every read and write to the Supabase database
      store.tsx      Shared state: what happens when you press each button
    lib/             Feed ranking, timestamps, SMART checks, the Supabase connection
  supabase/
    migrations/      The database setup, as SQL to run in Supabase
    theme.ts         Colors (Carolina blue and navy), fonts and spacing
```

If you know Python: `types.ts` is like a set of dataclasses, `store.tsx` is
like a class that holds the app's state with a method per button, and each
screen is a function that returns what to draw.

## Commands

```sh
npx expo start     # run the app
npm run typecheck  # check for type errors
npm run lint       # check for common mistakes
```

Built with Expo SDK 58, Expo Router and Supabase.

## Reviewing reports (Apple expects a response within about a day)

Reports can only be read from the Supabase dashboard, not the app.

1. Open **SQL Editor**, click **New query**, and run:

   ```sql
   select * from moderation.open_reports;
   ```

   Each row shows what was reported, why, who reported it, who posted it, and
   the content itself.
2. To remove something, open **Table Editor**, pick the table (`goals`,
   `tips`, `updates`, `replies`, `messages` or `profiles`), find the row by the
   `target_id` from the list, and delete it. To remove a person entirely, go to
   **Authentication > Users** and delete them (everything they posted goes too).
3. Mark the report handled, so it leaves the list:

   ```sql
   update reports set status = 'actioned' where id = 'paste the report_id here';
   ```

   Use `'dismissed'` instead of `'actioned'` when nothing needed removing.

## The word filter

The database refuses goals, tips, updates, replies, messages, group names and
profiles that contain a listed word, and the app says "Some words in this
aren't allowed on PYN." To change the list, open **Table Editor >
blocked_terms**: add a row to block a word (lowercase letters and spaces),
or delete one to allow it. No app update needed.

## Push notifications

The database sends them through Expo's push service when something lands in
someone's Activity tab or they get a message, plus a reminder to post an
update every 1 to 3 days (never more than one a day, only 9am to 8pm their
time). Each person chooses what they get in **Settings > Notifications**.

Pushes don't work in Expo Go; they need a real build of the app, so they're
ready to test once the Apple developer account is approved:

1. In the `app` folder, run `npx eas-cli@latest init` and log in with your
   Expo account. It adds a project id to `app.json`; commit that change.
2. Build with EAS (steps to come with the TestFlight setup). When PYN opens
   in that build, it asks to send notifications and registers the phone.
