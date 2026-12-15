# RentEasy MVP

RentEasy is a small rental marketplace MVP built with Node.js, Express, EJS, browser JavaScript, and MongoDB. Visitors can browse and search without an account. Account holders can publish items with photos, request rental dates, manage requests, and start a private chat with a listing owner. There is one inbox thread per pair of users, even when they chat about more than one listing. Chat supports image and document attachments and refreshes while open.

## Run it on Windows

1. Install Node.js 18 or later and MongoDB Community Server, then start the MongoDB service. You can use MongoDB Atlas instead if you do not want a local database.
2. Open PowerShell and run:

   ```powershell
   cd "$env:USERPROFILE\Desktop\RentEasy"
   Copy-Item .env.example .env
   notepad .env
   ```

3. In `.env`, keep the local `MONGODB_URI` if MongoDB is running on this computer. For Atlas, replace it with your connection string. Replace `AUTH_SECRET` with a long random value (at least 32 characters); do not share or commit `.env`.
4. Install and start the app:

   ```powershell
   npm.cmd install
   npm.cmd start
   ```

5. Open [http://localhost:3000](http://localhost:3000). Keep the PowerShell window open while using the site. Press `Ctrl+C` there to stop it.

Use `npm.cmd` in PowerShell to avoid the Windows script-policy error for `npm.ps1`.

## Main flow

1. Browse listings and search by name or category without signing in.
2. Create an account, then publish a listing and add one or more photos.
3. Choose rental dates on a listing and send a booking request. The app calculates a daily-rate total and prevents overlapping pending or confirmed requests.
4. Open a listing and choose **Message owner** to start a chat. Open **My chats** on the home page to return to previous conversations. Owners can accept or decline pending rental requests; renters can cancel them. Both participants can attach supported image or document files.

## MVP limits

This MVP does not process payments, verify identity, handle delivery, or include ratings/reviews. Uploads are stored on the app server's disk, so they are suitable for local development and a small demo; a deployed service should use managed file storage. MongoDB and the app server need to remain available for the site to work.

## Project layout

- `server.js` — Express server and MongoDB connection
- `routes/api.js` — account, listing, booking, and chat API
- `models/` — MongoDB schemas (kept outside the public web folder)
- `middleware/` — session authentication and error handling
- `views/` — marketplace, sign-in, and sign-up pages
- `public/` — browser JavaScript and styling, including the person-based chat inbox
- `uploads/` — listing photos and private chat attachments
