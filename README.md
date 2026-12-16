# MLGW Family Feud

A host-led survey game with a lighted answer board, face-offs, strikes, steals, and a timed bonus round. The MLGW Employee Edition includes 20 six-answer boards across All About MLGW, MLGW Workplace Humor, IT, ERP and GIS, Memphis and Utilities, and the Employee Holiday Party. Each regular board totals 100 simulated survey points.

## Start a game

1. Open the [GitHub Pages game](https://annie-do.github.io/mlgwfamilyfeud/) or open `index.html` locally in a current browser.
2. In **Setup**, enter the **Number of teams**, from 2 to 100. The host page creates that many team name fields. New teams start at zero. Changing the count keeps all players and moves only the players needed to rebalance. Reducing the count removes teams from the end of the list. Reset before removing a team with banked points or a current turn.
3. Click **Choose question** to select any prompt in the **Question pool** and choose the round type. Pick single, double, triple, or a custom multiplier. Use **Edit answer points** to change the board values. In **Fast Money**, pick a preset or select **Pick five questions** to build a set from the same pool.
4. Use **Reset game** to clear scores, strikes, answers, and timers and return to the first board with the same team names.

## Resume a saved game

The host page saves your game automatically as JSON in the browser’s local storage. Reopen the same game URL in the same browser profile to restore teams, scores, strikes, revealed answers, and Fast Money progress. Local-file saves and GitHub Pages saves are stored separately. Running clocks return paused at the last displayed second. Click **Resume clock** when the contestants are ready. An audience window left open during a host refresh reconnects automatically.

Use **Game file → Save game file** to download your scores, team names, roster, and round progress as a JSON file. On another computer, open the game and choose **Game file → Load game file**. The loaded game reflects the saved moment.

## Set up the two screens

- **Host.** Keep the original window open on your laptop. Click an answer in the host key to reveal it and add its points to the round pot. For automatic matching, open **Type a guess** below the answer key. Switching sound on plays a test tone in the host window.
- **Audience.** Click **Audience screen** to open a separate window. Move it to an extended monitor or projector and click **Full screen** or press **F**. The live audience view stays connected to the host window on the same computer. To use a saved game on another computer, load the game file there before opening its audience window.

## Check players in over the internet

The host game and guest form both open on GitHub Pages. A Cloudflare Worker receives guest names and returns team assignments.

1. On the host laptop, open the [game](https://annie-do.github.io/mlgwfamilyfeud/) and choose **Team check-in → Online QR check-in**.
2. Enter the host password and select **Start online check-in**. Choose **Open QR display**, move that window to the projector, and click **Full screen** or press **F**. Guests can scan with their phones using mobile data or Wi-Fi.
3. Keep the host game open so it can assign players to teams. Other tabs in the same browser profile can reopen the same QR. The display shows each assigned team and its players as they check in. Select **End online check-in** when finished to close the guest link. The host’s saved roster stays in the game. Rooms close automatically after eight hours.

### Deploy the hosted check-in service

From the repository root, sign in to [Cloudflare Workers](https://developers.cloudflare.com/workers/wrangler/commands/#login), deploy the Worker, and set a host password that only event hosts know.

```powershell
npx wrangler login --device
npx wrangler deploy --config check-in-worker/wrangler.toml
npx wrangler secret put HOST_PASSWORD --config check-in-worker/wrangler.toml
```

Set `checkInApi` in `check-in-config.js` to the HTTPS origin printed by Wrangler, with no trailing slash, and push the updated file to `main`. Keep the host password in the Worker secret.

### Use the Python helper with a Quick Tunnel

The Python helper can also use a [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). In the game, use **Team check-in → Local connection settings → Open local QR screen**.

1. Download or clone this repository onto the host laptop, then [install cloudflared](https://developers.cloudflare.com/tunnel/downloads/). Open two terminals in the game folder.
2. Start the tunnel in the first terminal and copy the HTTPS address ending in `.trycloudflare.com`.

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8767
   ```

3. In the second terminal, start the helper with the address from the first terminal.

   ```powershell
   python check_in.py --public-url https://YOUR-TUNNEL.trycloudflare.com
   ```

4. On the host laptop, open the [GitHub Pages game](https://annie-do.github.io/mlgwfamilyfeud/) or [the game served by the helper](http://127.0.0.1:8766/index.html). Choose **Team check-in → Local connection settings → Open local QR screen**. Keep the game, QR window, helper, and tunnel open. Once the screen says **Phone check-in is open**, scan it with a phone on mobile data and confirm that the submitted name gets a team and appears in the host roster.
5. Press **Ctrl+C** in both terminals when check-in is over. The next session gets a new QR link. The public link only gives guests access to the join form and their own assignment. Use port `8767` for the tunnel and leave **Helper port** in the game set to `8766`.

If cloudflared reports that it cannot connect to Cloudflare on port `7844`, run the host laptop on a network that allows the tunnel, such as an approved mobile hotspot. Guests can still use their own internet connections.

## Check players in on the same Wi-Fi and balance the teams

1. Open **Team check-in** to add players and see the rosters. Phone check-ins join a smallest team. For manual entries, choose **Smallest team** or a specific team. Use **Edit** beside a player to correct their name, move them to another team, or remove them. Use **Shuffle players** to randomly reassign everyone while keeping team sizes as even as possible. The roster autosaves with the game.
2. For phone check-in, run `python check_in.py` from the game folder on the host laptop. The helper uses port `8766` by default, and `http://127.0.0.1:8766/` previews the QR page. To connect team assignments, open **Team check-in → Local connection settings → Open local QR screen** from the game, move that window to the projector, and press **F** there for full screen. Keep the original game window open.
3. Guests on the same Wi-Fi scan the code, enter their names, and get their team on their phones. The QR screen shows the full rosters. On the game board, click a team’s player count to open its member grid. The host can click **Show on audience screen** to project that roster. Check-in uses the host laptop and Python’s standard library. Guest Wi-Fi must allow phones to reach the laptop.
4. If the QR screen lists the wrong network address, restart the helper with `python check_in.py --address YOUR_WIFI_IPV4`. To end phone check-in, press **Ctrl+C** in the terminal. The host roster remains available.
5. If port `8766` is in use, run `python check_in.py --port 8787` and set **Team check-in → Local connection settings → Helper port** to `8787`.

## Host a round

1. In the host window, click a team’s scorecard or its button in **Host controls** to pick who buzzed first. Choose **Play the board** or **Pass to** right away, or continue with a timed face-off. Click any team’s scorecard during play to change the active team and reset the answer clock. If no team finds a face-off answer, repeat the face-off.
2. Choose **Start 3s clock**, **Start 5s clock**, or **Start 10s clock** when a contestant is ready. Click the matching answer as soon as they speak, or click **Answer given** to stop the clock while you look for their response. An expired clock counts as a miss.
3. The face-off winner chooses to play or pass to another team. Correct answers add to the round pot. Each main-round miss adds a red X under the playing team’s score. After three strikes, choose which opponent tries to steal. Each opponent gets one guess. The first correct steal wins the pot and adds the points for that answer. If every opponent misses, the playing team wins the pot.
4. Select **Award round pot** during play to end the board and award its points to any team, or select **Award round points** when the board ends. You can change the amount or enter zero. **Reassign round pot** replaces the award before the next board. Use **Adjust points** to add or subtract points from any team. For automatic scoring, turn on **Automatically award round points** in **Setup**. If teams tie for the lead after three rounds, those teams play sudden death for a deciding point.
5. In **Fast Money**, read the first question before starting each clock. Player one gets 20 seconds for all five questions. Player two gets 25 seconds for the same five questions and must replace duplicate answers. When both players finish, each question appears alongside both answers and their points. The team needs 200 or more combined points to win the bonus. [Family Feud Live Fast Money rules](https://familyfeudlive.com/rules2019_03.pdf#page=9).

The **MLGW Employee Edition** Fast Money preset has five questions with several scored answers each. Click the answer the contestant gave to record its points and advance. Use **Pass / next question** to skip, or **Type a guess** to enter a response outside the answer key.

## Edit the questions

Edit `questions.js` and reload the browser. Each question has a ranked list of entries shaped like `['Barbecue', 30, ['bbq', 'barbeque']]`. Put the top answer first. Each entry contains the display label, point value, and optional accepted wordings. The host key lets you manually accept a wording that isn’t listed. An in-progress board keeps its saved answers. Your edits take effect when you start a new board.
