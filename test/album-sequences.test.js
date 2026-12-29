// Run with node --test test/album-sequences.test.js. No server or music needed.
"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const deck = fs.readFileSync(require.resolve("../docroot/js/amd/deck.js"), "utf8");

function library (state = {}) {
    const songs = {};
    ["A", "B", "C", "D"].forEach((path, i) => {
        songs[path] = {path, ti:path, ab:i < 3? "Suite" : "Single", ar:"Artist",
                       mdtn:i + 1, fq:"P"}; });
    const app = {
        pdat:{songsDict:() => songs, prst:(key) => (state[key] ||= {}),
              writeDigDat:() => { app.saved = JSON.stringify(state); }},
        svc:{},
        filter:{filteringPanelState:() => "on",
                filters:() => [{match:(s) => s.path === "B"}]},
        player:{playQueueMax:180}};
    const jt = {out:() => {}, tac2html:() => "",
                log:(msg) => assert.doesNotMatch(msg, /deck\.dispatch /),
                ellipsis:(s) => s};
    vm.runInNewContext(deck, {app, jt});
    const seq = (fn, ...args) => app.deck.dispatch("seq", fn, ...args);
    const link = (side, path) => seq("setNeighbor", songs.B, side, path);
    const paths = (queue) => Array.from(queue, (s) => s.path).join("");
    const expand = (keys, first) =>
        paths(seq("expand", Array.from(keys, (k) => songs[k]), songs[first]));
    return {app, songs, seq, link, paths, expand}; }

test("only the middle track matches, but autoplay keeps the suite together", () => {
    const {app, songs, link, paths, seq} = library();
    const build = (first) => paths(app.deck.dispatch("sqb", "makeSelectionQueue", first));
    assert.equal(build(), "B");
    link("after", "A");
    assert.equal(build(), "AB");
    link("before", "C");
    assert.equal(build(), "ABC");
    assert.equal(build(songs.B), "BC");  //do not restart the intro
    assert.equal(build(songs.D), "DABC");
    assert.equal(seq("invalidated", [songs.A, songs.B, songs.C], songs.D).length, 0);
    assert.equal(seq("invalidated", [songs.C], songs.B).length, 0);
    assert.equal(seq("invalidated", [songs.D], songs.B).length, 1);
    assert.equal(library(JSON.parse(app.saved)).expand("B"), "ABC");
    assert.equal(songs.B.fq, "P");
    assert.equal(songs.B.lp, undefined); });

test("play each sequence once, never cut one to fill the queue", () => {
    const {app, link, expand, seq, songs} = library();
    link("after", "A");
    link("before", "C");
    assert.equal(expand("CBDA"), "ABCD");
    app.player.playQueueMax = 2;
    assert.equal(expand("DB"), "D");
    assert.equal(expand("BD"), "D");
    seq("setNeighbor", songs.A, "before", "");
    assert.equal(expand("B"), "BC");
    link("before", "");
    assert.equal(expand("B"), "B"); });

test("exclude unavailable tracks and respect Don't Suggest", () => {
    const {songs, link, expand, app} = library();
    link("after", "A");
    for(const fq of ["R", "I", "D", "U", "M"]) {
        songs.A.fq = fq;
        assert.equal(expand("BD"), "D"); }
    songs.A.fq = "P";
    app.svc.okToPlay = (s) => s !== songs.A;
    assert.equal(expand("BD"), "D");
    delete songs.A;
    assert.equal(expand("BD"), "D");
    link("after", "");
    assert.equal(expand("BD"), "BD"); });

test("snoozing a queued movement removes its group but keeps the current song", () => {
    const queue = {paths:["D", "A", "B", "C"], idx:0};
    const {app, link, paths} = library({"deck.csq":queue});
    app.util = {dfs:() => ""};
    let played;
    app.player.playSongQueue = (source, songs) => { played = paths(songs); };
    link("after", "A");
    link("before", "C");
    app.deck.dispatch("csa", "exciseSongByIndex", 1);
    assert.equal(played, "D");
    assert.deepEqual(queue.paths, ["D"]); });

test("choose a particular copy, without crossing discs or filling gaps", () => {
    const {songs, seq, link, expand, paths} = library();
    songs.X = {...songs.A, path:"X", ar:"Guest"};
    songs.Y = {...songs.A, path:"Y", mddn:2};
    assert.equal(paths(seq("choices", songs.B, "after")), "AX");
    link("after", "X");
    assert.equal(expand("B"), "XB");
    link("after", "Y");
    assert.equal(expand("B"), "XB");
    songs.C.mdtn = 4;
    assert.equal(seq("choices", songs.B, "before").length, 0); });
