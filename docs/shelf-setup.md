# Setting up a shelf in Google Drive

A shelf is a Google Drive folder of prepared files (`.shelfvideo`) that an app
reads from, such as "Kids Library" for youtube-clone or "Desk Snacks" for
desk-snacks. Each app has its own shelf and its own **device account**: a
separate, regular (adult, not Family Link) Google account that the app's devices
sign in with. It has Viewer access to that shelf and nothing else, and the
app's Google Cloud project lives on it.

Setting one up takes about 20 minutes, once per app, in a browser on the Mac.
Until it's done, the app's Google Drive features stay hidden and everything
else works.

## The shelf

1. **Create the folder** in the Google Drive of the account that keeps the
   videos, for example `My Drive/Desk Snacks`.
2. **Prepare videos into it** (see the [README](../README.md)), through Google
   Drive for desktop: `SHELF` (in `.env`, or `--dest`) is the folder's path in
   the Drive mount that syncs, under `~/Library/CloudStorage/`.

## The device account

3. **Create the device account** in a separate browser profile
   (accounts.google.com → Create account → For my personal use, adult birth
   date) and turn on its 2-Step Verification. Stay signed in only as this
   account for the Cloud steps below: Google's console uses whichever account
   is active.
4. **Share the shelf** from the account that owns it: Share → add the device
   account as Viewer. No folder settings need changing.
5. **Check access** as the device account: drive.google.com → Shared with me
   shows the folder and offers Download on its files. Optionally: right-click
   the folder → Organize → Add shortcut to My Drive.

## The Google Cloud project (as the device account)

6. **Project:** console.cloud.google.com → New project (no organization, no
   billing). APIs & Services → Library → enable **Google Drive API** and
   **Google Picker API**.
7. **Consent screen:** APIs & Services → OAuth consent screen → Get started.
   App name and support email (the device account); Audience: External. Under
   Branding: home page = the app's address, authorized domain = its domain.
   Data access → Add or remove scopes: add
   `https://www.googleapis.com/auth/drive.readonly` (a restricted scope; if it
   isn't in the list, paste it under "Manually add scopes"), then Update and
   Save. Audience → Test users: add the device account, and leave the app in
   Testing: test users need no Google review.
8. **Credentials** (APIs & Services → Credentials → Create credentials):
   - **OAuth client ID:** Web application. Authorized JavaScript origins: the
     app's origin only, for example `https://roumail.github.io` (no path, no
     trailing slash). No redirect URIs. The app doesn't use the client secret.
   - **API key:** then Edit it. Application restrictions: Websites → the
     app's address with `/*`, for example `https://roumail.github.io/desk-snacks/*`.
     API restrictions: only Google Picker API.

## The app

9. **Put two values in the app's GitHub repo** (Settings → Secrets and
   variables → Actions), then deploy the app's latest release again so its site
   serves them:

   | Name | Where | Where to find it | Looks like |
   |---|---|---|---|
   | `GOOGLE_CLIENT_ID` | Variables | Credentials → OAuth 2.0 Client IDs → your client | `123456789012-abc123….apps.googleusercontent.com` |
   | `GOOGLE_API_KEY` | Secrets | Credentials → API keys → your key → Show key | `AIza` + 35 letters, digits, `-` and `_` |

   The client ID is public by design (its leading digits, the project number,
   are what the Picker needs). The API key is served to the browser too, but
   keep its only copies in GitHub and the Cloud console: don't paste it into
   notes, docs or a repo.
10. **On each device:** open the app online and sign in to Google as the
    device account when it asks. The first time, Google says it "hasn't
    verified this app" (it stays in Testing): Continue, then allow "See and
    download all your Google Drive files". Then pick files or a folder under
    Shared with me (or the shortcut). If the sign-in window doesn't open, check
    Settings → Safari → Block Pop-ups, or try from the site in a Safari tab.

## Later

- **Removing an app's access:** the device account's myaccount.google.com →
  Security → Your connections to third-party apps lists the app with read-only
  access to Google Drive; access can be removed there.
- **Replacing the API key** (copied somewhere it shouldn't be, or its quota
  being used up): Credentials → your key → Rotate key (or create a new key with
  the same restrictions, then delete the old one) → update the `GOOGLE_API_KEY`
  secret → deploy the app's latest release again.
