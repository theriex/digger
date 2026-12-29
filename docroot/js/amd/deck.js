/*global app, jt */
/*jslint browser, white, long, for, unordered */

//Deck display interface and actions
app.deck = (function () {
    "use strict";

    var mgrs = {};  //general container for managers 
    function mdfs (mgrfname, ...args) {  //module dispatch function string
        return app.util.dfs("deck", mgrfname, args);
    }


    //Song dupe tracker handles persisting songs with possible copies
    mgrs.sdt = (function () {
        function simplifiedMatch (str) {
            var sm = str;
            //See related appdat.py standardized_colloquial_match used for
            //equivalence matching during collaboration.
            //try: (I wan't a) Real Test (Part 2) featuring me [2020 remaster]
            //Convert "(Part 1)" to "[Part 1]" to hide from parentheticals strip
            //Need to match (Pt. 1) or "part" in whatever language.  Willing
            //to consider someone might have "(Part 12)".
            sm = sm.replace(/\(([^)]*\d\d?)\)/g, "[$1]");
            //Strip all parentheticals
            sm = sm.replace(/\([^)]*\)\s*/g, "");
            //Convert "[Part 1]" back to "(Part 1)", or change original
            sm = sm.replace(/\[([^\]]*\d\d?)\]/g, "($1)");
            //Remove any text enclosed in brackets
            sm = sm.replace(/\[[^\]]*\]/g, "");
            //Remove any trailing "featuring whoever" statement
            sm = sm.replace(/\sfeaturing.*/ig, "");
            sm = sm.trim();
            if(!sm) {
                jt.log("simplifiedMatch reduced to nothing: " + str);
                sm = str; }
            return sm; }
        function findDupesForSong (song, markplayed) {
            var res = [];
            const mti = simplifiedMatch(song.ti).toLowerCase();
            const mar = simplifiedMatch(song.ar).toLowerCase();
            Object.entries(app.pdat.songsDict()).forEach(function ([p, s]) {
                if(p !== song.path &&  //original song is not a dupe
                   s.ti && s.ti.toLowerCase().startsWith(mti) &&
                   s.ar && s.ar.toLowerCase().startsWith(mar) &&
                   (!s.fq || (!s.fq.includes("D") &&
                              !s.fq.includes("U")))) {
                    if(markplayed) {
                        //not updating s.pc/fq since not actually played
                        if(!s.lp || s.lp < song.lp) {
                            s.pd = "dupe";
                            s.lp = song.lp; } }
                    res.push(s); } });
            return res; }
        function removeDuplicateSongs (queue, appendToEnd) {
            var res; var md = {};  //match dictionary
            queue.forEach(function (song) {
                const mti = simplifiedMatch(song.ti).toLowerCase();
                const mar = simplifiedMatch(song.ar).toLowerCase();
                const key = mti + mar;
                md[key] = md[key] || [];
                md[key].push(song); });
            res = Object.values(md).map((arr) => arr[0]);  //dupes removed
            if(appendToEnd) {  //push any dupe songs found onto end of queue
                Object.values(md).forEach(function (arr) {
                    res.push(...arr.slice(1)); }); }
            return res; }
    return {
        getSongDupes: findDupesForSong,
        markDupesPlayed: function (song) { findDupesForSong(song, true); },
        dedupeSongList: removeDuplicateSongs
    };  //end mgrs.sdt returned functions
    }());


    //factored utility functions
    mgrs.util = (function () {
        var qsodisp = null;
        var qsos = [{id:"playnow", tt:"Play this song right now",
                     img:"play.png", act:"playnow"},
                    {id:"tiredskip", tt:"Note song as tired and skip",
                     img:"snooze.png", act:"snooze", x:"hst"}];
        function runFilter (ms, frms, fcs, filtname, matchtest) {
            var res = [];  //memoized songs that passed the filter test
            ms.forEach(function (m) {
                if(matchtest(m.so)) {  //match filter against song object
                    res.push(m); }
                else {
                    m.rf = filtname;   //note rejecting filter name
                    frms.push(m); } });
            fcs.push({fnm:filtname, sc:res.length});
            return res; }
    return {
        makeToggle: function (spec) {
            var div = jt.byId(spec.id);
            div.style.display = "inline-block";
            div.style.position = "relative";
            spec.w = spec.w || 20;
            spec.h = spec.h || 20;
            div.style.height = spec.h + "px";
            div.style.width = spec.w + "px";
            div.style.verticalAlign = "middle";
            div.style.cursor = "pointer";
            div.title = spec.ti;
            const opas = {onimg:0.0, offimg:1.0};
            const imgstyle = "position:absolute;top:0px;left:0px;" +
                "width:" + spec.w + "px;" + "height:" + spec.h + "px;";
            div.innerHTML = jt.tac2html(
                [["img", {cla:"ico20 inv", id:spec.id + "onimg",
                          src:spec.onimg,
                          style:imgstyle + "opacity:" + opas.onimg}],
                 ["img", {cla:"ico20 inv", id:spec.id + "offimg",
                          src:spec.offimg,
                          style:imgstyle + "opacity:" + opas.offimg}]]);
            spec.tfc[spec.id] = function (activate, reflectonly) {
                var onimg = jt.byId(spec.id + "onimg");
                var offimg = jt.byId(spec.id + "offimg");
                if(activate) {
                    div.dataset.togstate = "on";
                    onimg.style.opacity = 1.0;
                    offimg.style.opacity = 0.0;
                    if(!reflectonly) {
                        spec.togf(true); } }
                else {  //turn off
                    div.dataset.togstate = "off";
                    onimg.style.opacity = 0.0;
                    offimg.style.opacity = 1.0;
                    if(!reflectonly) {
                        spec.togf(false); } } };
            jt.on(div, "click", function (ignore /*event*/) {
                var offimg = jt.byId(spec.id + "offimg");
                spec.tfc[spec.id](offimg.style.opacity > 0); }); },
        setPanelResultHeight: function (targname, headername) {
            const pdd = jt.byId("pandeckdiv").offsetHeight;
            const dhd = jt.byId("deckheaderdiv").offsetHeight;
            var avh = pdd - dhd - 20;  //panel 14 pad and 6 margin
            if(headername) {
                avh -= jt.byId(headername).offsetHeight; }
            jt.byId(targname).style.height = avh + "px"; },
        filterByFilters: function (songs, fcs) {
            var fpms = songs.map((s, i) => ({oi:i, rf:"", so:s}));  //memoize
            var frms = [];  //filter rejected memoized songs
            fcs = fcs || [];
            fcs.length = 0;  //clear any and all previous filtering stat entries
            fcs.push({fnm:"Saved", sc:fpms.length});  //unfiltered count
            fpms = runFilter(fpms, frms, fcs, "Deckable", app.deck.isDeckable);
            if(app.filter.filteringPanelState() !== "off") {
                app.filter.filters("active").forEach(function (ftr) {
                    const fname = ftr.sumname || ftr.pn;
                    fpms = runFilter(fpms, frms, fcs, fname, ftr.match); }); }
            return {passed:fpms, failed:frms}; },
        songIdentHTML: function (song, emptytxt) {
            var idh = [];
            if(song) {
                idh.push(["span", {cla:"dstispan", "data-dsId":song.dsId,
                                   style:(app.deck.isUnrated(song)?
                                          "" : "font-weight:bold;")},
                          song.ti]);
                idh.push(" - ");
                idh.push(["span", {cla:"dsarspan"}, song.ar || "Unknown"]);
                if(song.ab) {
                    idh.push(" - ");
                    idh.push(["span", {cla:"dsabspan"}, song.ab || ""]); } }
            return jt.tac2html(idh) || emptytxt || ""; },
        execQSO: function (action, mgrnm, idx) {
            //options overlay already cleared from event percolation..
            //mgrs.util.togQSOpts(mgrnm, idx);  //remove actions overlay
            const path = mgrs[mgrnm].songByIndex(idx).path;
            //current working data may be stale, especially on mobile platforms
            const ww = "execQSO " + action + " " + mgrnm;
            app.pdat.reloadDigDat(ww, false, function () {
                const song = app.pdat.songsDict()[path];
                switch(action) {
                case "playnow":   //either from csa or hst display
                    mgrs.csa.playGivenSong(song);
                    break;
                case "snooze": 
                    if(song.fq === "N") { song.fq = "P"; }  //played
                    app.player.dispatch("sfq", "bumpTired", song);
                    song.lp = new Date().toISOString();
                    song.pc = (song.pc || 0) + 1;
                    song.pd = "snoozed";
                    mgrs.csa.exciseSongByIndex(idx);
                    break;
                default: jt.log("execQSO unknown action " + action); } }); },
        togQSOpts: function  (mgrnm, idx) {
            const optdivid = "da" + mgrnm + idx;
            const optlinkid = "dsl" + mgrnm + idx;
            if(qsodisp) {  //currently displayed, toggle off
                jt.out(qsodisp.divid, "");
                jt.byId(qsodisp.linkid).style.color = null;
                qsodisp = null;
                return; }
            if(mgrnm === "hst") {
                const pberr = mgrs.hst.playbackError(idx);
                if(pberr) {
                    return jt.out(optdivid, pberr); } }
            qsodisp = {divid:optdivid, linkid:optlinkid};
            jt.byId(optlinkid).style.color = "#ffab00";
            jt.out(optdivid, jt.tac2html(
                qsos.filter((o) => !o.x || o.x.indexOf(mgrnm) < 0)
                    .map((o) =>
                        ["a", {href:"#" + o.id, title:o.tt, cla:"sopa",
                               onclick:mdfs("util.execQSO", o.act,
                                            mgrnm, idx)},
                         ["div", {cla:"dsoidiv"},
                          ["img", {src:"img/" + o.img, cla:"ptico"}]]]))); },
        mostRecentlyPlayedFirst: function (a, b) {
            if(a.lp && b.lp) { return b.lp.localeCompare(a.lp); }
            if(a.lp && !b.lp) { return -1; }
            if(!a.lp && b.lp) { return 1; } },
        findIndexByLastPlayedTimestamp: function (paths) {
            if(!paths || !paths.length) {
                jt.log("deck.util.fIBLPT no paths given to check against");
                return -1; }
            const mrs = Object.values(app.pdat.songsDict())
                  .sort(mgrs.util.mostRecentlyPlayedFirst);
            const fqsi = mrs.findIndex((s) => s.path === paths[0]);
            if(fqsi < 0) {
                jt.log("deck.util.fIBLPT first song path not in songs");
                return -1; }
            const played = mrs.slice(0, fqsi + 1).reverse();
            // jt.log("deck.util.fIBLPT most recently played songs:");
            // for(idx = 0; idx < played.length && idx < 6; idx += 1) {
            //     jt.log("  " + idx + " p:" + paths[idx].slice(-20) + ", m:" +
            //            played[idx].path.slice(-20)); }
            if(played.some((s, i) => s.path !== paths[i])) {
                jt.log("deck.util.fIBLPT playback order differs");
                return -1; }
            return played.length - 1; },
        displayQueuedSongs: function (mgrnm, divid, songs) {
            if(!songs.length) {
                return jt.out(divid, mgrs[mgrnm].emptyQueueDisplay()); }
            const songsdiv = jt.byId(divid);
            songsdiv.innerHTML = "";
            songs.forEach(function (song, idx) {
                var sd = document.createElement("div");
                sd.className = "decksongdiv";
                sd.innerHTML = jt.tac2html(
                    ["div", {cla:"songtitlediv"},
                     [["a", {href:"#songactions", title:"Show song options",
                             onclick:mdfs("util.togQSOpts", mgrnm, idx),
                             id:"dsl" + mgrnm + idx},
                       mgrs.util.songIdentHTML(song)],
                      ["div", {cla:"decksongactdiv",  //toggle off if clicked
                               onclick:mdfs("util.togQSOpts", mgrnm, idx),
                               id:"da" + mgrnm + idx}]]]);
                songsdiv.appendChild(sd); }); }
    };  //end mgrs.util returned functions
    }());


    //Album links are local playback preferences, not ratings. Store the
    //actual paths chosen by the listener (including the album edition).
    mgrs.seq = (function () {
        function pairs () {
            return app.pdat.prst("deck.sequences").pairs || []; }
        function neighbor (path, side) {
            const i = side === "after"? 1 : 0;
            const pair = pairs().find((p) => p[i] === path);
            return pair && pair[1 - i]; }
        function sequence (path) {
            const paths = [path];
            let prev = neighbor(path, "after");
            while(prev && !paths.includes(prev)) {
                paths.unshift(prev);
                prev = neighbor(prev, "after"); }
            let next = neighbor(path, "before");
            while(next && !paths.includes(next)) {
                paths.push(next);
                next = neighbor(next, "before"); }
            return paths; }
        function choices (song, side) {
            if(!song.ab || song.ab === "Singles" || !song.mdtn) { return []; }
            const after = side === "after";
            const track = Number(song.mdtn) + (after? -1 : 1);
            if(track < 1) { return []; }
            const disc = Number(song.mddn || 1);
            const opposite = after? "before" : "after";
            const album = Object.values(app.pdat.songsDict()).filter((s) =>
                s.ab === song.ab && Number(s.mddn || 1) === disc &&
                Number(s.mdtn) === track && app.deck.isDeckable(s));
            return album.filter(function (s) {
                const linked = neighbor(s.path, opposite);
                return !linked || linked === song.path; }); }
    return {
        choices: choices,
        neighbor: neighbor,
        sequence: sequence,
        setNeighbor: function (song, side, path) {
            if(path && !choices(song, side).some((s) => s.path === path)) {
                return; }  //library may have changed while tuning
            const after = side === "after";
            const links = pairs().filter((p) => p[after? 1 : 0] !== song.path);
            if(path) {
                links.push(after? [path, song.path] : [song.path, path]); }
            app.pdat.prst("deck.sequences", "updated").pairs = links;
            app.pdat.writeDigDat("deck.seq"); },
        expand: function (songs, first) {
            if(!pairs().length) { return songs; }
            const sd = app.pdat.songsDict();
            const result = [];
            const used = new Set();
            songs.forEach(function (song) {
                if(used.has(song.path)) { return; }
                let paths = sequence(song.path);
                paths.forEach((p) => used.add(p));
                //Explicit play or a rebuild mid-sequence must not rewind.
                const pinned = first && first.path === song.path;
                if(pinned) { paths = paths.slice(paths.indexOf(song.path)); }
                if(result.length + paths.length <= app.player.playQueueMax &&
                   paths.every((p) => sd[p] && app.deck.isDeckable(sd[p]))) {
                    result.push(...paths.map((p) => sd[p])); }
                else if(pinned) { result.push(song); } });
            return result; },
        invalidated: function (remaining, current) {
            const filtered = mgrs.util.filterByFilters(remaining);
            if(!pairs().length) { return filtered.failed; }
            //Only one song needs to match the filters to carry its group.
            const matched = new Set(filtered.passed.map((m) => m.so.path));
            if(current) { matched.add(current.path); }
            return filtered.failed.filter((m) => !app.deck.isDeckable(m.so) ||
                !sequence(m.so.path).some((p) => matched.has(p))); }
    };
    }());


    //The selection queue builder handles creating a queue of play-eligible
    //songs distributed by artist, least recently played first.
    mgrs.sqb = (function () {
        var pfsg = null;  //optional play first song
        var apls = [];    //all playable songs (ignoring frq & filtering)
        var lras = [];    //least recently played artists
        var sbas = [];    //songs by artists
        var resq = [];    //result queue
        var fcs = [];     //filtering counts
        const csk = {m:"init"};  //"ongoing", "lastpass", "disabled"
        function compilationSkip (sq, aq) {
            if(csk.m === "disabled") { return false; }
            if(!sq.length) { return false; }
            if(sq[sq.length - 1].ab === aq[0].ab) {
                if(csk.m === "init") { csk.m = "ongoing"; }
                return true; }
            csk.m = "init";  //found a different artist not on same album
            return false; }
        function lastPlayedComparator (a, b) {
            if(a.lp && b.lp) { return a.lp.localeCompare(b.lp); }
            if(a.lp && !b.lp) { return 1; }  //unplayed before played
            if(!a.lp && b.lp) { return -1; } }
        function getAllPlayableSongs () {
            apls = Object.values(app.pdat.songsDict())
                .sort(lastPlayedComparator);    //oldest first
            apls = mgrs.util.filterByFilters(apls, fcs)
                .passed.map((m) => m.so);
            //Consider an order of magnitude more than supported by playback
            //to maximize breadth of artists in resulting queue.
            apls = apls.slice(0, 10 * app.player.playQueueMax);
            apls = mgrs.sdt.dedupeSongList(apls); }
        function resetWorkspace (playFirstSong) {
            pfsg = playFirstSong || null;
            fcs = [];
            apls = null;
            lras = null;
            sbas = [];
            resq = []; }
        function shuffleArray (arr, startidx, endidx) {  //Fisher-Yates shuffle
            var i; var j; var temp;
            startidx = startidx || 0;
            endidx = endidx || arr.length - 1;
            for(i = endidx; i >= startidx; i -= 1) {
                j = Math.floor(Math.random() * i);
                temp = arr[i];
                if(!temp) {  //should never happen, complain loudly
                    throw("arr index " + i + " was undefined"); }
                arr[i] = arr[j];
                arr[j] = temp; } }
        function shuffleInitialArtistMRP () {
            var eidx;
            if(lras.length < 2) { return; }  //nothing to shuffle
            eidx = lras.findIndex((a) => a.mrp !== lras[0].mrp);
            if(eidx < 0) { eidx = lras.length; }
            eidx = eidx - 1;  //eidx now last index of equiv mrp songs
            if(eidx >= 1) {  //have at least 2 artists to shuffle
                jt.log("shuffleInitialArtistMRP range 0-" + eidx);
                shuffleArray(lras, 0, eidx); } }
        function fetchLeastRecentlyPlayedArtists () {
            const ad = {};
            getAllPlayableSongs();
            apls.forEach(function (s) {  //init the artist dict entries
                ad[s.ar] = ad[s.ar] || {ar:s.ar,
                                        mrp:"1970-01-01T00:00:00Z"}; });
            Object.values(app.pdat.songsDict()).forEach(function (s) {
                if(ad[s.ar] && s.lp && s.lp > ad[s.ar].mrp) {
                    ad[s.ar].mrp = s.lp; } });
            lras = Object.values(ad).sort((a, b) =>
                a.mrp.localeCompare(b.mrp));
            shuffleInitialArtistMRP();
            // function debuglogado (idx) {
            //     jt.log("  lras[" + idx + "] " + lras[idx].mrp + " " +
            //            lras[idx].ar); }
            // if(!lras.length) { jt.log("sqb: No artists"); }
            // if(lras.length) { debuglogado(0); }
            // if(lras.length > 1) { debuglogado(1); }
            // if(lras.length > 2) { debuglogado(lras.length - 1); }
            lras = lras.map((apo) => apo.ar); }
        function distributeLRPSongsAcrossArtists () {
            const ad = {};
            lras.forEach(function (artist) {
                ad[artist] = {ar:artist, songs:[]}; });
            apls.forEach(function (s) {
                ad[s.ar].songs.push(s); });
            sbas = lras.map((artist) => ad[artist]);
            // function dlogarttl (idx) {
            //     jt.log("  sbas[" + idx + "] " + sbas[idx].songs.length +
            //            " " + sbas[idx].ar); }
            // if(!sbas.length) { jt.log("sqb: No song distribution"); }
            // if(sbas.length) { dlogarttl(0); }
            // if(sbas.length > 1) { dlogarttl(1); }
            // if(sbas.length > 2) { dlogarttl(sbas.length - 1); }
            jt.log("deck.sqb " + apls.length + " songs distributed across " +
                   sbas.length + " artists"); }
        function unwindDistributedSongsIntoQueue () {
            var cas = sbas;  //current artists to consider
            var ras = [];
            resq = [];
            csk.m = "init";  //reset compilation skipping
            while(cas.length && resq.length < app.player.playQueueMax) {
                ras = [];
                cas.forEach(function (sba) {
                    if(!compilationSkip(resq, sba.songs)) {
                        resq.push(sba.songs.shift()); }
                    if(sba.songs.length) {  //more to contribute
                        ras.push(sba); } });
                if(csk.m === "ongoing") { csk.m = "lastpass"; }
                else if(csk.m === "lastpass") { csk.m = "disabled"; }
                cas = ras; }
            const qed = function (qe, idx) {
                const elems = ["resq[" + idx + "]", qe.lp || "nolpval",
                               jt.ellipsis(resq[idx].ti, 30), "-",
                               jt.ellipsis(resq[idx].ar, 30)];
                return " " + elems.join(" "); };
            if(resq.length) {
                jt.log("sqb most recent artist: " + resq[resq.length - 1].ar); }
            jt.log("sqb result: " + resq.length + " songs," +
                   resq.slice(0, 3).map((s, i) => qed(s, i)));
            resq = resq.slice(0, app.player.playQueueMax); }
        function prependPlayFirstSongIfSpecified () {
            if(pfsg) {
                resq = resq.filter((s) => s.path !== pfsg.path);
                resq.unshift(app.pdat.songsDict()[pfsg.path]);
                resq = resq.slice(0, app.player.playQueueMax); } }
    return {
        //If provided, the play first song will be placed first in the queue,
        //regardless whether it matches or is play-eligible.
        makeSelectionQueue: function (playFirstSong) {
            jt.log("sqb.makeSelectionQueue " +
                   (playFirstSong? playFirstSong.path : "No first song"));
            resetWorkspace(playFirstSong);
            fetchLeastRecentlyPlayedArtists();
            distributeLRPSongsAcrossArtists();
            unwindDistributedSongsIntoQueue();
            prependPlayFirstSongIfSpecified();
            return mgrs.seq.expand(resq, pfsg); },
        getFilterCounts: function () { return fcs; }
    };  //end mgrs.sqb returned functions
    }());


    //Continuous Select Autoplay manager handles filtered playback with
    //info and access to history.
    mgrs.csa = (function () {
        const toggleButtons = {};
        const rpqtd = {  //rebuild playback queue call thrashing damper
            tmo:null,           //timeout identifier
            lc:new Date(0),     //last call
            maxf:3200,          //max call frequency
            mint:50};           //minimum timeout
        function csqTitles (idx, len) {
            idx = idx || 0;
            len = len || 5;
            const end = idx + len;
            const csq = app.pdat.prst("deck.csq");
            const sd = app.pdat.songsDict();
            const songs = csq.paths.slice(idx, end).map((p) => sd[p]);
            return songs.map((s, i) => (idx + i) + ":" + 
                             jt.ellipsis(s.ti, 30)); }
        function indicateDeckRebuildProcessing () {
            app.util.activeBg("csaqueuediv", true);
            setTimeout(function () {
                app.util.activeBg("csaqueuediv", false); }, 2700); }
        function redrawPlaylistDisplay () {
            const csq = app.pdat.prst("deck.csq");
            const sd = app.pdat.songsDict();
            //csq.idx is currently playing song, display rest
            const songs = csq.paths.slice(csq.idx + 1).map((p) => sd[p]);
            mgrs.util.displayQueuedSongs("csa", "csaqueuediv", songs); }
        function playQueueFromIndex () {
            const csq = app.pdat.prst("deck.csq");
            const sd = app.pdat.songsDict();
            const songs = csq.paths.slice(csq.idx).map((p) => sd[p]);
            redrawPlaylistDisplay();
            app.player.playSongQueue("deck.csa", songs); }
        function setAndPlayQueue (songs) {
            const csq = app.pdat.prst("deck.csq");
            csq.paths = songs.map((s) => s.path);
            csq.idx = 0;
            app.pdat.prst("deck.csq", "updated");
            redrawPlaylistDisplay();
            if(songs.length) {
                app.player.playSongQueue("deck.csa", songs); } }
        function rebuildPlaybackQueue (pfsg, reason) {
            //A play first song is specified if choosing a song from search,
            //otherwise try keep the currently playing song, or rebuild from
            //scratch and play the first queued song.
            const logpre = "rebuildPlaybackQueue ";
            jt.log(logpre + reason);
            const nps = app.player.nowPlayingSong();
            if(!pfsg) {
                //if the song is no longer playing, it might have been the
                //last song on the album, or it was intentionally paused.
                //Either way it is better to not play it again.
                if(nps && app.player.currentPlaybackState() === "playing") {
                    pfsg = nps; } }
            //Calls may be in response to digdat being updated, so yield
            //to ongoing notice processing before rebuilding.
            rpqtd.diff = Date.now() - rpqtd.lc.getTime();
            if(rpqtd.diff > rpqtd.maxf) {    //past the damping window
                rpqtd.wait = rpqtd.mint; }   //use minimium timeout wait
            else {
                rpqtd.wait = rpqtd.maxf; }   //use maximum timeout wait
            if(rpqtd.tmo) {  //already waiting to run, don't schedule another
                return jt.log("pbq rebuild already scheduled"); }
            indicateDeckRebuildProcessing();
            rpqtd.lc = new Date();
            rpqtd.tmo = setTimeout(function () {
                rpqtd.tmo = null;
                const queue = mgrs.sqb.makeSelectionQueue(pfsg);
                if(!queue || !queue.length) {
                    jt.log(logpre + "empty queue");
                    setAndPlayQueue([]); }
                else if(queue.length === 1 && nps &&
                        queue[0].path === nps.path) {
                    jt.log(logpre + "only currently playing song in queue");
                    setAndPlayQueue([]); }
                else {
                    setAndPlayQueue(queue); } }, rpqtd.wait); }
        function restoreAutoplaySelectionQueueSettings () {
            const csq = app.pdat.prst("deck.csq");
            if(!csq.paths) {
                csq.paths = [];
                csq.idx = -1;
                app.pdat.prst("deck.csq", "updated"); } }
        function updateSelectionFilteringInfoDisplay () {
            var dfcs = JSON.parse(JSON.stringify(mgrs.sqb.getFilterCounts()));
            if(!dfcs.length) {
                return jt.out("deckfresdiv", jt.tac2html("Info unavailable")); }
            const csq = app.pdat.prst("deck.csq");
            const offset = ((csq.idx >= 0)? csq.idx : 0);
            const lastfc = dfcs[dfcs.length - 1];
            lastfc.sc -= offset;  //decrement frequency eligible count by offset
            jt.out("deckfresdiv", jt.tac2html(
                ["table", {id:"filtsumtable"},
                 dfcs.map((fc) =>
                     ["tr",
                      [["td", {cla:"dinfrectd"},
                        ["span", {cla:"dinfrectspan"}, fc.fnm + ": "]],
                       ["td",
                        ["span", {cla:"dinfrecnspan"}, String(fc.sc)]]]])])); }
        function checkDataStaleError (dbo, np) {
            if(!dbo.uilp) {  //no timestamp recorded from last playSongQueue
                return "no dbo.uilp, current queue not valid"; }
            if((!np.lp || np.lp < dbo.uilp) &&  //lazy lp update or stale
               jt.elapsedSince(dbo.arts, "seconds") > 42) {
                //the app data was loaded a while ago, and np.lp should
                //have been updated by now.
                return "invalid np.lp value, likely stale data"; }
            return ""; }
        function verifyNowPlayingLastPlayed (song) {
            var pos = 0;
            const currst = app.player.currentPlaybackStatus();
            if(currst) {  //have full player status
                pos = currst.pos; }
            const minlp = new Date(Date.now() - pos).toISOString();
            if(song.lp < minlp) {
                jt.log("verifyNowPlayingLastPlayed updating song.lp from " +
                       song.lp + " to " + minlp);
                song.lp = minlp; } }
        function remainingQueuedSongs (asq) {
            var npi = 0;
            const sd = app.pdat.songsDict();
            const songs = asq.paths.map((p) => sd[p]);
            const nps = app.player.nowPlayingSong();
            if(nps) {
                npi = Math.max(songs.findIndex((s) => s.path === nps.path),
                               0); }
            return songs.slice(npi + 1); }
        function verifyPlaybackQueue (np) {
            const logpre = "verifyPlaybackQueue ";
            const vpq = {mrpi:-1, npi:-1, oop:[], err:"no playback queue"};
            const csq = app.pdat.prst("deck.csq");
            if(!csq.paths.length) { return vpq; }
            const sd = app.pdat.songsDict();
            const songs = csq.paths.map((p) => sd[p]);
            songs.forEach(function (song, qidx) {
                if(song.path === np.path) {
                    verifyNowPlayingLastPlayed(song);
                    vpq.npi = qidx; }   //note now playing song index
                if(song.lp && (qidx === 0 ||
                               (vpq.npi >= 0 && song.lp >= songs[vpq.npi].lp &&
                                songs[qidx - 1].lp <= song.lp))) {
                    vpq.mrpi = qidx; }  //update most recently played index
                if(vpq.npi >= 0 &&  //caught up to now playing song
                   qidx > vpq.mrpi &&  //gone past most recently played song
                   song.lp > songs[vpq.mrpi].lp) {  //played before queue pos
                    vpq.oop.push(song); } }); //note out of order playback
            vpq.err = "";
            if(vpq.npi < 0) {
                vpq.err("now playing song not in queue"); }
            if(!vpq.err && vpq.mrpi < vpq.npi) {
                vpq.err = "non-sequential playback"; }
            if(!vpq.err && vpq.oop.length) {
                const ds = vpq.oop.slice(0, 4).map((s) =>
                    ({path:s.path, ti:jt.ellipsis(s.ti, 30)}));
                jt.log(logpre + "invalidated " + JSON.stringify(ds));
                vpq.err = vpq.oop.length + " queued songs invalidated"; }
            if(!vpq.err && vpq.npi === songs.length - 1) {
                vpq.err = "no songs left in queue"; }
            return vpq; }
        function verifyQueuedPlayback (npStatusVerified) {
            var logpre = "verifyQueuedPlayback ";
            const dbo = app.pdat.dbObj();
            if(!dbo) {
                return jt.log(logpre + "quit, no dbo yet"); }
            const csq = app.pdat.prst("deck.csq");
            if(!csq.paths.length) {
                return rebuildPlaybackQueue(null, "no songs in csq.paths"); }
            const np = app.player.nowPlayingSong();
            if(!np) {
                if(npStatusVerified) {
                    return rebuildPlaybackQueue(null, "no playing song"); }
                jt.log(logpre + "verifying now playing song");
                return app.player.reqUpdatedPlaybackStat(function (/*stat*/) {
                    verifyQueuedPlayback(true); }); }
            //have dbo, csq.paths, np
            const staleDataError = checkDataStaleError(dbo, np);
            if(staleDataError) {
                return app.pdat.reloadDigDat(logpre + staleDataError, true); }
            const vpq = verifyPlaybackQueue(np);
            logpre += "npi:" + vpq.npi + ", mrpi:" + vpq.mrpi + ", ";
            if(vpq.err) {
                jt.log(logpre + "err: " + vpq.err);
                const keepsg = ((vpq.mrpi > vpq.npi)? null : np);
                return rebuildPlaybackQueue(keepsg, "vpq " + vpq.err); }
            jt.log(logpre + (csq.paths.length - (vpq.mrpi + 1)) +
                   " songs remaining in queue");
            csq.idx = vpq.mrpi;  //update queue index to match most recent play
            app.pdat.prst("deck.csq", "updated");
            redrawPlaylistDisplay(); }
        function digDatUpdated (/*digdat*/) {
            restoreAutoplaySelectionQueueSettings();
            if(mgrs.gen.getSongSeqMgrName() === "csa" &&
               app.filter.filtersReady()) {  //else wait for filtersChanged
                app.filter.squareSettingsWithUI();
                verifyQueuedPlayback(); } }
    return {
        initialize: function () {
            app.pdat.addDigDatListener("deck.csa", digDatUpdated); },
        makeHistoryToggle: function () {  //created by filter
            mgrs.util.makeToggle({
                tfc:toggleButtons, id:"toghistb", ti:"Playback History",
                onimg:"img/historyact.png", offimg:"img/history.png",
                togf:function (state) {
                    if(!state) {
                        jt.byId("deckhistorydiv").style.display = "none";
                        jt.byId("csaqueuediv").style.display = "block"; }
                    else {
                        jt.byId("deckhistorydiv").style.display = "block";
                        jt.byId("csaqueuediv").style.display = "none";
                        mgrs.hst.verifyDisplayContent(); } }}); },
        makeInfoToggle: function () {  //created by filter
            mgrs.util.makeToggle({
                tfc:toggleButtons, id:"toginfob", ti:"Filtering Information",
                onimg:"img/infoact.png", offimg:"img/info.png",
                togf:function (state) {
                    const disp = (state ? "block" : "none");
                    updateSelectionFilteringInfoDisplay();
                    jt.byId("deckfresdiv").style.display = disp; }});
            toggleButtons.toginfob(false); },
        playNextSong: function () {
            const csq = app.pdat.prst("deck.csq");
            if(csq.idx >= 0 && csq.idx < csq.paths.length - 1) {
                jt.log("csa.playNextSong: " + csqTitles(csq.idx, 3));
                csq.idx += 1;
                app.pdat.prst("deck.csq", "updated");
                playQueueFromIndex(); }
            else {
                jt.log("deck.csa.playNextSong: no songs left to play"); } },
        replayQueue: function () {
            playQueueFromIndex(); },
        playGivenSong: function (song) {
            toggleButtons.toghistb(false);  //close history display if open
            rebuildPlaybackQueue(song, "playGivenSong"); },
        filtersChanged: function () {
            if(mgrs.gen.getSongSeqMgrName() === "csa") {
                if(!mgrs.gen.dataReady()) {
                    return jt.log("csa.filtersChanged before dataReady"); }
                const logpre = "filtersChanged ";
                const csq = app.pdat.prst("deck.csq");
                if(csq.paths.length < 7) {  //worth a rebuild to try find more
                    rebuildPlaybackQueue(app.player.nowPlayingSong(),
                                         logpre + "with < 7 left"); }
                else {  //rebuild if any songs should no longer be queued
                    const rems = remainingQueuedSongs(csq);
                    const failed = mgrs.seq.invalidated(
                        rems, app.player.nowPlayingSong());
                    if(failed.length > 0) {
                        rebuildPlaybackQueue(app.player.nowPlayingSong(),
                                             logpre + failed.length +
                                             " songs invalidated."); } } } },
        forceRebuild: function () {
            if(mgrs.gen.getSongSeqMgrName() === "csa") {
                rebuildPlaybackQueue(null, "forceRebuild"); } },
        isCurrentOrNextSong: function (song) {
            const csq = app.pdat.prst("deck.csq");
            function test (i) {
                return (i >= 0 && i < csq.paths.length && song &&
                        song.path === csq.paths[i]); }
            return (test(csq.idx) || test(csq.idx + 1)); },
        songByIndex: function (idx) {  //index of song in visible queue
            //asq[idx] references now playing song. +1 is first song in queue
            const csq = app.pdat.prst("deck.csq");
            const pathidx = csq.idx + 1 + idx;
            return app.pdat.songsDict()[csq.paths[pathidx]]; },
        exciseSongByIndex: function (idx) {
            const csq = app.pdat.prst("deck.csq");
            idx += csq.idx + 1;  //adjust for queue pos and now playing song
            if(!csq.paths || csq.paths.length <= idx) {
                return jt.log("exciseSongByIndex invalid idx: " + idx); }
            //Snoozing an upcoming track must not leave half a sequence.
            const group = mgrs.seq.sequence(csq.paths[idx]);
            csq.paths = csq.paths.filter((p, i) =>
                i <= csq.idx || !group.includes(p));
            app.pdat.prst("deck.csq", "updated");
            playQueueFromIndex(); },    //update the player and persist queue
        emptyQueueDisplay: function () {
            var msgs = ["No matching songs found"];
            //modify filtering
            const filts = app.filter.filters("active");
            if(filts.some((f) => f.sumname && f.sumname.match(/^[+\-]/))) {
                //found a filter summary name like "+Flow"
                msgs.push("Try turning off keyword filters"); }
            else if(filts.some((f) =>
                f.rgfoc && (f.rgfoc.max - f.rgfoc.min < 80))) {
                msgs.push("Try wider energy level and approachability"); }
            //add more local playable songs and allow access to them
            else {
                msgs.push(jt.tac2html(
                    ["Add songs, ",
                     ["a", {href:"#reload",
                            onclick:(app.util.dfs("app", "pdat.reloadDigDat",
                                                  ["No songs on deck",
                                                   "true"]))},
                      "reload"],
                     " verify app access permission, ",
                     ["a", {href:"#rebuild",
                            onclick:mdfs("csa.forceRebuild")},
                      "rebuild"]])); }
            return jt.tac2html([msgs.join(". ") + ".",
                                ["div", {id:"nomusicstatdiv"}]]); },
        initDisplay: function () {
            jt.out("csadispdiv", jt.tac2html(
                [["div", {id:"panfiltdiv"}],
                 ["div", {id:"csacontentdiv"},
                  [["div", {id:"csaqueuediv"}],
                   ["div", {id:"deckhistorydiv"}],
                   ["div", {id:"fresframediv"},
                    ["div", {id:"deckfresdiv"}]]]]]));
            app.filter.initializeInterface(); },
        activateDisplay: function () {
            if(!jt.byId("panfiltdiv")) {
                mgrs.csa.initDisplay(); }
            mgrs.util.setPanelResultHeight("csaqueuediv", "panfiltdiv");
            mgrs.util.setPanelResultHeight("deckhistorydiv", "panfiltdiv");
            if(mgrs.gen.getSongSeqMgrName() === "csa") {
                verifyQueuedPlayback(); }
            else {  //sequence manager has changed, need to take control
                mgrs.gen.setSongSeqMgrName("csa", "csa.activateDisplay");
                rebuildPlaybackQueue(null, "sequence manager changed"); } }
    };  //end mgrs.csa returned functions
    }());


    //suggested albums manager handles what albums to suggest
    mgrs.sas = (function () {
        var sads = {contentdivid:"", togbuttondivid:"", toggleButtons:{}};
        var suggestedAlbums = null;
        const asgmx = 5;  //max number of album suggestions to display
        function makeAlbumKey (song) {
            if(!(song.ar && song.ab)) { return ""; }
            return song.ar + " - " + song.ab; }
        function calculateAlbumSuggestionsIfNeeded () {
            var abd = {};  //albums dictionary
            if(suggestedAlbums) { return; }  //already calculated
            Object.values(app.pdat.songsDict()).forEach(function (song) {
                if(app.deck.isPlayable(song) &&
                   song.ar && song.ar !== "Unknown" &&
                   song.ab && song.ab !== "Singles") {
                    const key = makeAlbumKey(song);
                    if(key) {
                        abd[key] = abd[key] || {
                            lrp:new Date().toISOString(),  //least recent played
                            mrp:new Date(0).toISOString(), //most recent played
                            songs:[]};
                        if(song.lp < abd[key].lrp) {
                            abd[key].lrp = song.lp; }
                        if(song.lp > abd[key].mrp) {
                            abd[key].mrp = song.lp; }
                        abd[key].songs.push(song); } } });
            suggestedAlbums = Object.values(abd)
                .filter((a) => a.songs.length >= 3);  //not a single from a comp
            suggestedAlbums.forEach(function (a) {  //calc recent max weighting
                a.rmw = (jt.isoString2Time(a.lrp).getTime() +
                         jt.isoString2Time(a.mrp).getTime()); });
            suggestedAlbums.sort(function (a, b) {
                return (a.rmw - b.rmw) || (b.songs.length - a.songs.length); });
            suggestedAlbums = suggestedAlbums.slice(0, asgmx); }
        function displaySuggestedAlbums () {
            calculateAlbumSuggestionsIfNeeded();
            if(!suggestedAlbums || !suggestedAlbums.length) {
                return jt.out(sads.contentdivid, "No albums available."); }
            jt.out(sads.contentdivid, jt.tac2html(
                [["div", {id:"albsuggstitlediv"}, "Suggested Albums"],
                 ["div", {id:"albsuggscontentdiv"},
                  suggestedAlbums.slice(0, asgmx).map((sa, idx) =>
                      ["div", {cla:"sgalbdiv"},
                       ["a", {href:"#play",
                              onclick:mdfs("sas.playSuggestedAlbum", idx)},
                        [["span", {cla:"sgalbarspan"},
                          sa.songs[0].ar],
                         "&nbsp;-&nbsp;",
                         ["span", {cla:"sgalbabspan"},
                          sa.songs[0].ab]]]])]])); }
        function digDatUpdated (/*dbo*/) {
            suggestedAlbums = null;
            if(mgrs.gen.getSongSeqMgrName() === "alb") {
                const dispdiv = jt.byId(sads.contentdivid);
                if(dispdiv && dispdiv.style.display === "block") {
                    displaySuggestedAlbums(); } } }
    return {
        initialize: function () {
            app.pdat.addDigDatListener("deck.sas", digDatUpdated); },
        togSuggestAlbums: function (togst) {
            sads.toggleButtons.togsuggb(togst); },
        playSuggestedAlbum: function (idx) {
            mgrs.alb.playAlbum(suggestedAlbums[idx].songs[0], true); },
        initSuggestionsDisplay: function (contentdivid, buttondivid) {
            sads.contentdivid = contentdivid;
            sads.buttondivid = buttondivid;
            mgrs.util.makeToggle({
                tfc:sads.toggleButtons, id:sads.buttondivid,
                ti:"Album Suggestions",
                onimg:"img/suggestact.png", offimg:"img/suggest.png",
                togf:function (state) {
                    const ds = (state ? "block" : "none");
                    jt.byId(sads.contentdivid).style.display = ds;
                    if(state) {
                        displaySuggestedAlbums(); }}}); }
    };  //end mgrs.sas returned functions
    }());


    //Album manager handles album display and playback.
    mgrs.alb = (function () {
        function makeAlbumSongDiv (song, idx, npi) {
            if(idx === npi) {  //index is the now playing song index
                return [["img", {src:"img/arrow12right.png",
                                 cla:"albumarrow inv"}],
                        song.ti]; }
            const tn = idx + 1;  //track number based on available songs
            return ["a", {href:"#playsong" + tn, title:"Play track " + tn,
                          cla:"albumsonglink",
                          onclick:mdfs("alb.playAlbumTrack", idx)},
                    song.ti]; }
        function redrawAlbumDisplay () {
            const apq = app.pdat.prst("deck.apq");
            if(!apq.paths || !apq.paths.length) {
                return jt.out("albplaydiv", "No Album Selected"); }
            const sd = app.pdat.songsDict();
            const songs = apq.paths.map((p) => sd[p]);
            jt.out("albplaydiv", jt.tac2html(
                [["div", {id:"albumtitlediv"},
                  [["div", {id:"abardispdiv"}, songs[apq.idx].ar],
                   ["div", {id:"abtidispdiv"}, songs[apq.idx].ab]]],
                 songs.map((song, idx) =>
                     makeAlbumSongDiv(song, idx, apq.idx))])); }
        function ambiguousAlbumArtist (apq) {
            return (apq.paths && apq.paths.length > 1 &&
                    apq.paths.find((s) => s.mdtn > 0) &&  //have track numbers
                    apq.paths[0].mdtn === apq.paths[1].mdtn &&  //both track#1
                    apq.paths[0].ar !== apq.paths[1].ar); }     //diff artists
        function setPathsAndIndexFromSong (song) {
            const apq = app.pdat.prst("deck.apq");
            apq.paths = Object.values(app.pdat.songsDict());
            apq.paths = apq.paths.filter((s) => s.ab === song.ab);
            apq.paths = apq.paths.sort(mgrs.alb.trackOrderComparator);
            if(ambiguousAlbumArtist(apq)) {  //limit to song artist
                apq.paths = apq.paths.filter((s) => s.ar === song.ar); }
            apq.paths = apq.paths.filter((s, idx, arr) =>  //skip diff loc dupe
                s.path === song.path || !idx || s.ti !== arr[idx - 1].ti);
            apq.paths = apq.paths.map((s) => s.path);  //songs->paths
            apq.idx = apq.paths.findIndex((p) => p === song.path);
            app.pdat.prst("deck.apq", "updated"); }
        function playAlbumFromIndex () {
            const apq = app.pdat.prst("deck.apq");
            const sd = app.pdat.songsDict();
            const songs = apq.paths.map((p) => sd[p]);
            const remaining = songs.slice(apq.idx);
            app.player.playSongQueue("deck.alb", remaining); }
        function verifyAlbumQueuedPlayback () {
            const logpre = "alb.verifyAlbumQueuedPlayback ";
            const apq = app.pdat.prst("deck.apq");
            const np = app.player.nowPlayingSong();
            if(np) {
                jt.log(logpre + "np.ti " + np.ti);
                const pst = {idx:apq.idx, abchg:false};
                apq.idx = apq.paths.findIndex((p) => p === np.path);
                if(apq.idx < 0) {  //playing a different album now
                    jt.log(logpre + "playing a different album");
                    pst.abchg = true;
                    //alb suggs may be up from initial app install state.
                    mgrs.sas.togSuggestAlbums(false);  //Outdated in any case.
                    setPathsAndIndexFromSong(np); }
                redrawAlbumDisplay();  //with updated apq.idx
                if(pst.abchg) {  //no prev queue or iOS gone off somewhere
                    jt.log(logpre + "taking over queued playback");
                    playAlbumFromIndex(); }
                else if(pst.idx !== apq.idx) {  //now playing song idx updated
                    jt.log(logpre + "saving updated album state");
                    app.pdat.writeDigDat("deck.alb"); } }
            else {  //nothing currrently playing
                jt.log(logpre + "no currently playing song");
                if(!apq.paths.length || apq.idx >= apq.paths.length - 1) {
                    //no songs or already played the last song
                    mgrs.sas.togSuggestAlbums(true); }
                else {  //have songs and not on last track
                    mgrs.sas.togSuggestAlbums(false);
                    redrawAlbumDisplay();
                    playAlbumFromIndex(); } } }
        function verifyRuntimeStateInitialized () {
            const apq = app.pdat.prst("deck.apq");
            if(!apq.paths) {  //need to initialize runtime state
                apq.paths = [];
                apq.idx = -1;
                app.pdat.prst("deck.apq", "updated"); } }
        function digDatUpdated (/*digdat*/) {
            verifyRuntimeStateInitialized();
            if(mgrs.gen.getSongSeqMgrName() === "alb") {
                //avoid potential recursive writeDigDat while handling notice
                setTimeout(verifyAlbumQueuedPlayback, 50); } }
    return {
        initialize: function () {
            app.pdat.addDigDatListener("deck.alb", digDatUpdated); },
        trackOrderComparator: function (a, b) {
            //sort by metadata disk number first
            if(a.mddn && !b.mddn) { return -1; }
            if(!a.mddn && b.mddn) { return 1; }
            if(a.mddn && b.mddn && a.mddn !== b.mddn) {
                return a.mddn - b.mddn; }
            //disk numbers equivalent, sort by track number
            if(a.mdtn && !b.mdtn) { return -1; }
            if(!a.mdtn && b.mdtn) { return 1; }
            if(a.mdtn && b.mdtn && a.mdtn !== b.mdtn) {
                return a.mdtn - b.mdtn; }
            //track numbers equivalent, sort by path
            return a.path.localeCompare(b.path); },
        playAlbum: function (song, fromBeginning) {
            //might be called from search while previously csa mode
            mgrs.gen.setSongSeqMgrName("alb", "playAlbum");
            if(!song) {
                jt.log("playAlbum no song given, suggesting albums");
                return mgrs.sas.togSuggestAlbums(true); }
            setPathsAndIndexFromSong(song);
            if(fromBeginning) {
                const apq = app.pdat.prst("deck.apq");
                apq.idx = 0;
                app.pdat.prst("deck.apq", "updated"); }
            mgrs.sas.togSuggestAlbums(false);
            redrawAlbumDisplay();
            playAlbumFromIndex(); },
        playAlbumTrack: function (idx) {  //queue index, not track number
            const apq = app.pdat.prst("deck.apq");
            const song = app.pdat.songsDict()[apq.paths[idx]];
            mgrs.alb.playAlbum(song); },
        playNextSong: function () {
            const apq = app.pdat.prst("deck.apq");
            if(apq.idx >= apq.paths.length - 1) {
                return jt.log("alb.playNextSong ignored, on last song"); }
            apq.idx += 1;
            app.pdat.prst("deck.apq", "updated");
            redrawAlbumDisplay();
            playAlbumFromIndex(); },
        replayQueue: function () {
            playAlbumFromIndex(); },
        initDisplay: function () {
            jt.out("albdispdiv", jt.tac2html(
                [["div", {id:"albsuggsframediv"},
                  ["div", {id:"albsuggsdiv", cla:"inv", style:"display:none"}]],
                 ["div", {id:"albsuggtogdiv"},
                  ["div", {id:"togsuggb"}]],
                 ["div", {id:"albplaydiv"}]]));
            mgrs.sas.initSuggestionsDisplay("albsuggsdiv","togsuggb");
            mgrs.sas.togSuggestAlbums(false); },
        activateDisplay: function () {
            if(!jt.byId("albsuggtogdiv")) {
                mgrs.alb.initDisplay(); }
            mgrs.util.setPanelResultHeight("albplaydiv");
            if(mgrs.gen.getSongSeqMgrName() === "alb") {
                verifyAlbumQueuedPlayback(); }
            else {  //sequence manager has changed, need to take control
                mgrs.gen.setSongSeqMgrName("alb", "alb.activateDisplay");
                mgrs.alb.playAlbum(app.player.nowPlayingSong()); } }
    };  //end mgrs.alb returned functions
    }());


    //Search manager handles search the search display
    mgrs.srch = (function () {
        var qstr = "";  //current query string
        var songs = null;
        var rslt = null;
        var counts = null;
        var sfds = [
            {f:"ar", pn:"Artist", ck:true},
            {f:"ab", pn:"Album", ck:true},
            {f:"ti", pn:"Title", ck:true},
            {f:"genrejson", pn:"Genre", ck:true}, //avail on mobile plats
            {f:"nt", pn:"Notes", ck:true}];
        function updateCounts (ignore /*artist*/, album/*, title*/) {
            //A compilation with lots of artists on one album should be
            //counted as one album.  This might collapse "Greatest Hits"
            //from two different artists, but that's preferable.
            counts.abs[album] = true;
            //Func is called once for each matching song, so just increment.
            //This total may differ from the countspan total in the upper
            //right of the app if there are ignore folders.  That's ok.
            counts.sc += 1; }
        function query2MatchExps (txt) {
            txt = txt.replace("*", ".*");  //allow wildcards in search terms
            const qonw = /"([^"]*)"|(\S+)/;  //quoted or non-whitespace
            const trms = txt.split(qonw).filter((t) => t && t.trim());
            return trms.map((t) => new RegExp("\\b" + t + "\\b", "i")); }
        function fieldMatch (fldval, rgxps) {
            return fldval && rgxps.some((re) => fldval.match(re)); }
        function regexMatch (fldvals, rgxp) {
            return fldvals.some((fv) => fv && fv.match(rgxp)); }
        function songMatch (song, flds, rgxps) {
            var mft = "";  //match field type: ar, ab, other
            const fldvals = flds.map((fld) => song[fld]);
            //every regex matches at least one field in the song
            if(rgxps.every((re) => regexMatch(fldvals, re))) {
                if(fieldMatch(song.ar, rgxps)) { mft = "ar"; }
                else if(fieldMatch(song.ab, rgxps)) { mft = "ab"; }
                else { mft = "other"; } }
            return mft; }
        function activeSearchFields () {
            var sfs = sfds.filter((fd) => fd.ck);
            sfs = sfs.map((fd) => fd.f);
            if(sfs.includes("genrejson")) {
                sfs.push("kws"); }
            return sfs; }
        function searchSongs () {
            if(!songs) {
                songs = Object.values(app.pdat.songsDict())
                    .filter((s) => app.deck.isSearchable(s)); }
            const rgxps = query2MatchExps(qstr.toLowerCase());
            const sfs = activeSearchFields();
            rslt = {};  //reset search results
            counts = {abs:{}, sc:0};
            songs.forEach(function (s, idx) {
                const mft = songMatch(s, sfs, rgxps);
                if(mft) {  //song matched search criteria, verify rslt entry
                    rslt[s.ar] = rslt[s.ar] ||
                        {matched:(mft === "ar"),
                         t:"ar", si:idx, es:{}};
                    const artist = rslt[s.ar];  //add albums to artist
                    artist.es[s.ab] = artist.es[s.ab] ||
                        {matched:(mft === "ab"),
                         t:"ab", si:idx, es:{}};
                    const album = artist.es[s.ab];  //add songs to album
                    album.es[s.ti] = album.es[s.ti] ||  //dupe possible
                        {matched:(mft === "other"),
                         t:"ti", si:idx, mddn:s.mddn, mdtn:s.mdtn,
                         path:s.path};
                    updateCounts(s.ar, s.ab, s.ti); } }); }
        function makeResultTAC (dict, context) {
            context = context || {lev:"0"};
            const sks = Object.keys(dict).sort(
                function (a, b) {
                    if(dict[a].t === "ti") {
                        return mgrs.alb.trackOrderComparator(dict[a],
                                                             dict[b]); }
                    else {
                        return a.localeCompare(b); } });
            return sks.map(function (fv, idx) {
                const det = dict[fv];
                const dln = {xpc:"",
                             val:["span", {cla:"srchresvspan"}, fv],
                             esdd:"block"};
                if(det.es) {  //need an expand/close control
                    dln.xpc = ["a", {cla:"srchxpctoga", href:"#close",
                                     onclick:mdfs("srch.togResExp", "event")},
                               "-"];
                    if(det.matched || context.parentMatched) {
                        dln.esdd = "none";
                        dln.xpc[1].href = "#expand";
                        dln.xpc[2] = "+"; } }
                if(det.matched) {  //bold the entry val
                    dln.val[1].cla = "srchresmatchvspan"; }
                if(det.t === "ab") {
                    dln.val = ["a", {href:"#playalbum",
                                     onclick:mdfs("srch.playAlbum", det.si)},
                               dln.val]; }
                if(det.t === "ti") {
                    const song = songs[det.si];
                    const elemid = "skst" + context.lev + "_" + idx;
                    const attrs = {href:"playsong", id:elemid,
                                   title:jt.escq(song.path),
                                   "data-fv":jt.escq(fv),
                                   onclick:mdfs("srch.playSong", det.si)};
                    if(!app.deck.isPlayable(song)) {
                        attrs.href = "unsupported";
                        attrs.cla = "noplaylinka";
                        attrs.onclick = mdfs("srch.unsuppSong", elemid); }
                    dln.val = ["a", attrs, dln.val]; }
                return ["div", {cla:"rslt" + det.t + "div"},
                        [dln.xpc,
                         dln.val,
                         (!det.es? "" : 
                          ["div", {cla:"rslt" + det.t + "childrendiv",
                                   style:"display:" + dln.esdd},
                           makeResultTAC(det.es, {
                               lev:context.lev + idx,
                               parentMatched:det.matched})])]]; }); }
    return {
        playAlbum: function (sidx) {
            mgrs.gen.dispMode("alb");
            mgrs.alb.playAlbum(songs[sidx], true); },
        playSong: function (sidx) {
            const song = songs[sidx];
            jt.log("srch.playSong " + JSON.stringify(song));
            mgrs.gen.dispMode("csa");
            mgrs.csa.playGivenSong(song); },
        unsuppSong: function (elemid) {
            const nsmsg = "Song format not supported by player";
            const elem = jt.byId(elemid);
            jt.log("srch.unsuppSong " + elemid + ": " + elem.title +
                   " (" + elem.dataset.fv + ")");
            if(elem.innerHTML === nsmsg) {
                elem.innerHTML = elem.title; }  //show path
            else if(elem.innerHTML === elem.title) {
                elem.innerHTML = elem.dataset.fv; }  //show title
            else {
                elem.innerHTML = nsmsg; } },
        togResExp: function (event) {
            const lnk = event.target;
            if(lnk.href.endsWith("#close")) {
                lnk.href = "#expand";
                lnk.innerHTML = "+"; }
            else {
                lnk.href = "#close";
                lnk.innerHTML = "-"; }
            const rsltdiv = lnk.parentElement;
            const rselems = Array.from(rsltdiv.children);
            const es = rselems[rselems.length - 1];
            if(es.style.display === "none") {
                es.style.display = "block"; }
            else {
                es.style.display = "none"; }
            jt.evtend(event); },
        updateSearchDisplay: function () {
            qstr = jt.byId("srchin").value || "";
            qstr = qstr.toLowerCase().trim();
            if(qstr) {  //show clear "x"
                jt.byId("clrsrchdiv").style.display = "inline-block"; }
            else {
                jt.byId("clrsrchdiv").style.display = "none"; }
            searchSongs();
            jt.out("srchcountsdiv", jt.tac2html(
                [Object.entries(counts.abs).length, " albums, ",
                 counts.sc, " songs"]));
            jt.out("srchresdiv", jt.tac2html(makeResultTAC(rslt))); },
        setSearchQueryString: function (txt) {
            qstr = txt; },
        clearSearch: function () {
            jt.byId("srchin").value = "";
            mgrs.srch.updateSearchDisplay(); },
        fcheckchg: function (idx) {
            sfds[idx].ck = !sfds[idx].ck;
            mgrs.srch.updateSearchDisplay(); },
        initDisplay: function () {
            jt.out("srchdispdiv", jt.tac2html(
                [["div", {id:"srchctrlsdiv"},
                  [["div", {id:"srchcountsdiv"}],
                   ["input", {type:"text", id:"srchin", size:20,
                              //placeholder:"artist/album/song...",
                              value:qstr,
                              oninput:mdfs("srch.updateSearchDisplay")}],
                   ["div", {id:"clrsrchdiv", style:"display:none"},
                    ["a", {href:"#clearsearch", title:"Clear search",
                           onclick:mdfs("srch.clearSearch")}, "x"]],
                   ["div", {id:"srchfieldsdiv"},
                    sfds.map((fd, idx) =>
                        ["div", {cla:"srchfcbdiv"},
                         [["input", {type:"checkbox", id:"sfcb" + fd.f + "in",
                                     value:fd.f, checked:jt.toru(fd.ck),
                                     onchange:mdfs("srch.fcheckchg", idx)}],
                          ["label", {fo:"sfcb" + fd.f + "in"}, fd.pn]]])]]],
                 ["div", {id:"srchresdiv"}]])); },
        activateDisplay: function () {
            if(!jt.byId("srchctrlsdiv")) {
                mgrs.srch.initDisplay(); }
            mgrs.util.setPanelResultHeight("srchresdiv", "srchctrlsdiv");
            mgrs.srch.updateSearchDisplay(); }
    };  //end mgrs.srch returned functions
    }());


    //History manager holds functions related to history update and tracking.
    mgrs.hst = (function () {
        var pps = [];  //previously played songs
        var stats = {};  //informational counts from song walk through
        function incrementPlayDispositionCount (disposition) {
            disposition = disposition || "noval";
            stats.pdc[disposition] = stats.pdc[disposition] || 0;
            stats.pdc[disposition] += 1; }
        function songDataUpdated () {
            stats = {ttl:0, tlp:0, pdc:{}};  //reset stats
            const songs = Object.values(app.pdat.songsDict())
                  .filter((s) => app.deck.isPlayable(s));
            pps = [];  //reset previously played songs
            songs.forEach(function (song) {
                stats.ttl += 1;
                if(song.lp) {  //filter for songs marked as played
                    stats.tlp += 1;
                    incrementPlayDispositionCount(song.pd);
                    pps.push(song); } });
            jt.log("deck.hst rebuilt from " + stats.tlp + "/" + stats.ttl +
                   " songs. " + JSON.stringify(stats.pdc));
            pps = pps.sort(function (a, b) {
                return b.lp.localeCompare(a.lp); })
                .slice(0, 100);
            if(jt.byId("deckhistorydiv").style.display === "block") {
                mgrs.hst.verifyDisplayContent(); } }
    return {
        initialize: function () {
            app.pdat.addDigDatListener("deck.hst", songDataUpdated); },
        emptyQueueDisplay: function () {
            return "No songs played yet"; },
        songs: function () { return pps; },
        songByIndex: function (idx) { return pps[idx]; },
        playbackError: function (idx) {
            var playerr = "";
            const song = pps[idx];
            if(song.pd.startsWith("error")) {
                playerr = song.pd.slice(5).trim(); }
            return playerr; },
        //prepend the song to history so it can be accessed for playback
        noteSongPlayed: function (song) {
            pps = pps.filter((s) => s.path !== song.path);
            pps.unshift(song); },
        verifyDisplayContent: function () {
            if(!pps.length) {
                return jt.out("deckhistorydiv", "No songs played yet"); }
            mgrs.util.displayQueuedSongs("hst", "deckhistorydiv", pps); }
    };  //end mgrs.hst returned functions
    }());


    //hub service utility manager handles general hub communication processing
    //in support of specific platform svc implementations.
    mgrs.hsu = (function () {
        function writeUpdatedAccount (updacc) {
            var conf = app.pdat.configObj();
            var accts = conf.acctsinfo.accts;
            var aidx = accts.findIndex((a) => a.dsId === updacc.dsId);
            updacc.token = accts[aidx].token;
            accts[aidx] = updacc;
            app.pdat.writeConfig("deck.hsu.writeUpdatedAccount"); }
        function safeSongFieldValue (s, f, t) {
            var val = s[f];
            if(typeof val !== "string") {
                jt.log("safeSongFieldValue correcting " + f + " field for '" +
                       t + "' Song " + s.dsId + " ti: " + s.ti + ", ar: " +
                       s.ar + ", ab: " + s.ab);
                val = String(val);
                if(val === "undefined") {
                    const dflts = {ti:"Unknown", ar:"Unknown", ab:"Singles"};
                    val = dflts[f] || "Bad Field"; } }
            return val; }
        function songFieldComp (a, b, f) {
            var af = safeSongFieldValue(a, f, "a");
            var bf = safeSongFieldValue(b, f, "b");
            //Definitely need case-insensitive to match database storage.
            //Probably best to be lenient about accents also.
            return af.localeCompare(bf, undefined,
                                    {sensitivity:"base"}) === 0; }
        function updateLocalSong (dbo, s) {
            var vc = "Upd";
            var ls = dbo.songs[s.path];
            if(!ls) {  //song was last updated from some other setup
                vc = "Map";
                ls = Object.values(dbo.songs).find((x) =>
                    ((x.dsId === s.dsId) ||
                     (songFieldComp(x, s, "ti") &&
                      songFieldComp(x, s, "ar") &&
                      songFieldComp(x, s, "ab")))); }
            if(!ls) {  //new song from some other setup
                vc = "Nmp";  //not mapped.  Deleted file or bad metadata.
                ls = s; }
            const flds = [
                "modified", "dsId",   //note hub db info locally for sync
                "ti", "ar", "ab",     //if changed elsewhere, reflect here
                "el", "al", "rv",     //update knobs and stars
                "kws", "nt",          //update keywords and notes
                "lp", "pd", "pc"];    //copy most recent play info
            if(!(ls.fq.startsWith("D") || ls.fq.startsWith("U"))) {
                flds.push("fq"); }
            flds.forEach(function (fld) { ls[fld] = s[fld]; });
            jt.log("updls " + vc + " " + ls.dsId + ": " + ls.path);
            return ls; }
    return {
        noteSynchronizedAccount: function (updacc) {
            app.top.dispatch("hcu", "deserializeAccount", updacc);
            jt.log("svc.usr.noteUpdatedAccoount musfs: " +
                   JSON.stringify(updacc.musfs));
            writeUpdatedAccount(updacc); },
        updateSynchronizedSongs: function (updsongs) {
            if(updsongs.length) {
                const dbo = app.pdat.dbObj();
                updsongs.forEach(function (s) {
                    updateLocalSong(dbo, s); });
                app.pdat.writeDigDat("deck.hsu.updateSynchronizedSongs"); } }
    };  //end mgrs.hsu returned functions
    }());


    //general manager is main interface for the module
    mgrs.gen = (function () {
        const mdms = [   //major display modes
            {mgr:"csa", name:"Continuous", img:"deck.png"},
            {mgr:"alb", name:"Album", img:"album.png"},
            {mgr:"srch", name:"Search", img:"search.png"}];
        const gsi = {  //general state information
            datr:"init",  //data readiness "ready"
            dfltSeqMgrName:"csa"};
        function validSeqMgrName (name) {
            return (name === "csa" || name === "alb"); }
        function ssmn () {
            if(!app.pdat.dbObj()) { return gsi.dfltSeqMgrName; }
            const dg = app.pdat.prst("deck.gen");
            if(!dg.seqmgr) {
                dg.seqmgr = gsi.dfltSeqMgrName;
                app.pdat.prst("deck.gen", "updated"); }
            return dg.seqmgr; }
        function checkDataReady () {
            return gsi.datr === "ready"; }
    return {
        getSongSeqMgrName: ssmn,
        dataReady: checkDataReady,
        setSongSeqMgrName: function (mgr, srcstr) {
            jt.log("deck.gen.setSongSeqMgrName " + mgr + " " + srcstr);
            const dg = app.pdat.prst("deck.gen");
            dg.seqmgr = mgr;
            app.pdat.prst("deck.gen", "updated"); },
        dispMode: function (mgrname, activation) {
            mdms.forEach(function (dm) {
                jt.byId(dm.mgr + "mdmbdiv").className = "mdmbdiv";
                jt.byId(dm.mgr + "dispdiv").style.display = "none"; });
            jt.byId(mgrname + "mdmbdiv").className = "mdmbdivact";
            jt.byId(mgrname + "dispdiv").style.display = "block";
            if(activation !== "displayOnly" && (activation === "init" ||
                                                ssmn() !== mgrname)) {
                mgrs[mgrname].activateDisplay(); } },  //setSongSeqMgrName
        currentlyPlayingSongChanged: function () {
            const song = app.player.nowPlayingSong();
            jt.log("deck.currentlyPlayingSongChanged: " +
                   (song? song.ti : "nothing"));
            //do not change the sequence manager (ep 28mar25)
            mgrs[ssmn()].activateDisplay(); },
        playNextSong: function () {
            mgrs[ssmn()].playNextSong(); },
        replayQueue: function () {
            mgrs[ssmn()].replayQueue(); },
        songStatusUpdated: function () {
            mgrs[ssmn()].activateDisplay(); },
        initDisplay: function () {
            jt.out("pandeckdiv", jt.tac2html(
                [["div", {id:"deckheaderdiv"},
                  mdms.map((dm) =>
                      ["div", {cla:"mdmbdiv", id:dm.mgr + "mdmbdiv",
                               onclick:mdfs("gen.dispMode", dm.mgr)},
                       ["img", {cla:"mdmbimg inv", title:dm.name,
                                src:"img/" + dm.img,
                                onclick:mdfs("gen.dispMode", dm.mgr)}]])],
                 ["div", {id:"deckcontentdiv"},
                  mdms.map((dm) =>
                      ["div", {cla:"mdmdispdiv", id:dm.mgr + "dispdiv",
                               style:"display:none;"}])]]));
            mdms.forEach(function (dm) {
                if(mgrs[dm.mgr].initDisplay) { mgrs[dm.mgr].initDisplay(); }});
            mgrs.gen.dispMode(ssmn(), "displayOnly"); },
        initialize: function () {
            app.pdat.addApresDataNotificationTask("deckDataInit", function () {
                const songcount = Object.values(app.pdat.songsDict()).length;
                app.top.dispCount(songcount, "avail");
                const dg = app.pdat.prst("deck.gen");
                if(!dg.seqmgr || !validSeqMgrName(dg.seqmgr)) {
                    jt.log("deckDataInit setting default deck.seqmgr");
                    mgrs.gen.setSongSeqMgrName(gsi.dfltSeqMgrName,
                                               "genApresCheck"); }
                gsi.datr = "ready";
                mgrs.gen.dispMode(dg.seqmgr, "init"); }); }
    };  //end mgrs.gen returned functions
    }());

return {
    init: function () {
        mgrs.gen.initDisplay();
        Object.entries(mgrs).forEach(function ([name, mgr]) {
            if(mgr.initialize) {
                jt.log("initializing deck." + name);
                mgr.initialize(); } }); },
    filtersChanged: mgrs.csa.filtersChanged,
    forceRebuild: mgrs.csa.forceRebuild,
    currentlyPlayingSongChanged: mgrs.gen.currentlyPlayingSongChanged,
    playNextSong: mgrs.gen.playNextSong,  //player skip
    replayQueue: mgrs.gen.replayQueue,    //player sleep activation
    songStatusUpdated: mgrs.gen.songStatusUpdated,
    isUnrated: function (s) {  //matches appdat.py is_unrated_song
        return (!s.kws && s.el === 49 && s.al === 49); },
    isSearchable: function (s) {  //not Deleted or Ignore folder.
        //if you copy a song onto your phone and then can't find it, that's
        //exceptionally annoying.  Allow it to be found in search, but
        //report if it's not playable.
        return (!s.fq || !s.fq.match(/^[DI]/)); },
    isPlayable: function (s) {  //not Deleted, Unreadable, Ignore. okToPlay
        return ((!s.fq || !s.fq.match(/^[DUI]/)) &&
                (!app.svc.okToPlay || app.svc.okToPlay(s))); },
    isDeckable: function (s) {  //not Reference-only or Metadata-mismatch
        return (app.deck.isPlayable(s) &&
                (!s.fq || !s.fq.match(/^[RM]/))); },
    dispatch: function (mgrname, fname, ...args) {
        try {
            return mgrs[mgrname][fname].apply(app.deck, args);
        } catch(e) {
            jt.log("deck.dispatch " + mgrname + "." + fname + " " + e +
                   " " + e.stack);
        } }
};  //end of module returned functions
}());
