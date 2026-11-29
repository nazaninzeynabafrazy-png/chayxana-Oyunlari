# Deploy the money server (Cloudflare dashboard, tablet is OK)

1. Cloudflare -> Storage & Databases -> D1 -> Create database. Name: cayxana-money.
2. Open it -> Console. Paste ALL of schema.sql -> Execute.
3. Workers & Pages -> Create -> Worker. Name: cayxana-money -> Deploy -> Edit code.
   Delete everything, paste ALL of worker.js -> Deploy.
4. Worker -> Settings -> Bindings -> Add -> D1 database.
   Variable name: DB   Database: cayxana-money -> Deploy.
5. Worker -> Settings -> Variables and Secrets -> Add (type Secret):
   ADMIN_KEY       = a long password only you know
   POSTBACK_SECRET = another long password (give it to the ad network)
6. Worker -> Settings -> Trigger Events -> Cron -> add:  35 20 * * *
   (runs every day at 00:05 Tehran time)
7. Open https://chayxana-zenginlik.<your-name>.workers.dev/admin
   Type ADMIN_KEY -> Stats. You should see users: 0.

Test: Admin -> change setting force_money_on = 1 to try payouts. Set it back to 0 after.
