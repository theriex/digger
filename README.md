# digger
Contextual music library access.

## What it is

Digger is a shuffle-style music library player interface with controls to match music for your listening context. Prebuilt downloads, screenshots and overview information is available on [DiggerHub](https://diggerhub.com). Digger is a single page web app that can be run from any browser or webview, the Digger app is supported by its svc module for access to music and app data storage files. For this main Digger project, svc is implemented as a localhost microserver. All javascript code.


## Customize

Digger copies the default [config.json](https://github.com/theriex/digger/blob/master/config.json) to .digger_config.json in your home folder.  To customize, change the values to work for you:

 * port: The port the local digger server should listen on.
 * musicPath: Where to find music files on your computer.
 * ignoredirs: Subdirectories of musicPath that should be skipped.
 * dbPath: Where you want to put your digger music data file (digdat.json).
 * exPath: Where exported songs should be copied to.
 * spawn: Optional command to run when digger starts up.


## Install

To install Digger directly from source:
  1. Download the digger source and switch to that folder.
  2. Install [node.js](https://nodejs.org/en/download/) if you don't already have it already.
  3. Install the supporting packages:

    npm install node-fetch@2
    npm i music-metadata
    npm install node-static
    npm i -S formidable

Run digger from the folder where you downloaded it:

    node digger.js

Open [http://localhost:6980](http://localhost:6980)


## Status

See the issues page for ongoing development.  Get in touch via email.

© 2025 Eric Parker
