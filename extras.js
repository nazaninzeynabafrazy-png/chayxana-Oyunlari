/* extras.js - Compete section: Battles, Tournaments, League, Clans */
(function () {
  try {
    var byId = function (id) { return GAMES.find(function (g) { return g.id === id; }); };

    /* 1. four cards in one hub section */
    var bt = byId('battles'), lg = byId('league');
    if (bt) { bt.name = 'Battles'; bt.category = 'compete'; bt.notes = 'Best-of-3 battles against an AI opponent. Win gems and rank.'; }
    if (lg) lg.category = 'compete';
    if (!byId('tournaments')) GAMES.push({ id: 'tournaments', name: 'Tournaments', status: 'Playable vs AI', notes: '8-player knockout tournaments: quarter-final, semi-final and final. Win the cup and gems.', playable: true, category: 'compete' });
    if (!byId('clans')) GAMES.push({ id: 'clans', name: 'Clans', status: 'Online', notes: 'Join or create a clan, chat with your team and share the clan chest.', playable: true, category: 'compete' });
    var order = ['battles', 'tournaments', 'league', 'clans'];
    var items = order.map(byId).filter(Boolean);
    order.forEach(function (id) { var i = GAMES.findIndex(function (g) { return g.id === id; }); if (i >= 0) GAMES.splice(i, 1); });
    var at = GAMES.findIndex(function (g) { return g.id === 'allscores'; });
    GAMES.splice.apply(GAMES, [at < 0 ? GAMES.length : at, 0].concat(items));
    var statsTitle = GAME_CATEGORIES.stats; delete GAME_CATEGORIES.stats;
    GAME_CATEGORIES.compete = 'Compete'; GAME_CATEGORIES.stats = statsTitle;
    GAME_ACCENTS.tournaments = '#E0A82E'; GAME_ACCENTS.clans = '#5FA8D3';

    /* 2. names in Persian and Azerbaijani */
    Object.assign(FA, { 'Compete': 'رقابت', 'Battles': 'نبردها', 'Tournaments': 'مسابقه‌ها', 'Clans': 'قبیله‌ها' });
    Object.assign(AZB, { 'Compete': 'یاریش', 'Battles': 'ساواشلار', 'Tournaments': 'تورنیرلر', 'Clans': 'قبیله‌لر' });
    Object.assign(FA_NOTES, {
      battles: 'نبرد سه‌دوری با حریف هوش مصنوعی؛ جواهر و رتبه بگیر',
      tournaments: 'مسابقه‌های حذفی هشت‌نفره: یک‌چهارم، نیمه‌نهایی و فینال؛ جام و جواهر بگیر',
      clans: 'به یک قبیله بپیوند یا بساز، با تیمت گپ بزن و صندوق قبیله را شریک شو'
    });
    Object.assign(AZB_NOTES, {
      battles: 'سونی اینتئللکت رقیبله اوچ اویونلوق ساواش؛ جواهر و رتبه قازان',
      tournaments: 'سکّیز نفرلیک چیخما تورنیرلر: دؤرددە بیر، یاریم فینال و فینال؛ کوبوک و جواهر قازان',
      clans: 'بیر قبیله‌یه قوشول یا یارات، کومانداینلا یازیش و قبیله صندوغونو بؤلوش'
    });

    /* 3. Battles and Tournaments are two separate screens */
    var rb = renderBattles;
    renderBattles = function () {
      var tour = currentGameId === 'tournaments';
      btUiMode = tour ? 'tour' : 'battle';
      rb();
      try {
        var h = view.querySelector('.game-title'); if (h) h.textContent = tour ? 'Tournaments' : 'Battles';
        var sub = view.querySelector('.game-sub');
        if (sub) sub.textContent = tour ? 'Play an 8-player knockout tournament against AI opponents. Win the cup, gems and rank.' : 'Play a best-of-3 battle against an AI opponent. Win gems and rank.';
        var m = view.querySelector('.diff-btn[data-g="mode"]');
        if (m) { var row = m.parentElement, lab = row.previousElementSibling; if (lab && lab.tagName === 'P') lab.remove(); row.remove(); }
        var stats = view.querySelector('.bj-stats');
        if (stats && stats.children.length === 3) { stats.children[tour ? 1 : 0].style.display = 'none'; stats.children[2].style.display = tour ? '' : 'none'; if (!tour) stats.children[0].style.display = 'none'; }
        var hist = view.lastElementChild;
        if (hist) Array.from(hist.children).forEach(function (r) { if ((r.textContent.indexOf('Tournament') >= 0) !== tour) r.remove(); });
      } catch (e) {}
    };
    RENDER_FNS.tournaments = function () { renderBattles(); };

    /* 4. Clans page (opens the clan window that already exists) */
    RENDER_FNS.clans = function () {
      view.innerHTML = '<h2 class="game-title">Clans</h2><p class="game-sub">Join or create a clan, chat with your team and share the clan chest.</p>' +
        '<div class="btn-row"><button class="btn" id="clOpen" type="button">Open my clan</button></div>';
      faDir(view);
      document.getElementById('clOpen').addEventListener('click', clanShowDialog);
      clanShowDialog();
    };

    /* 5. keep the new cards out of the profile game list */
    pfGames = function () {
      var skip = ['gemstats', 'chesslessons', 'allscores', 'battles', 'tournaments', 'league', 'clans', 'profile', 'wallettest', 'walletlive', 'shop'];
      return GAMES.filter(function (g) { return g.playable && skip.indexOf(g.id) < 0; });
    };

    if (typeof backLink !== 'undefined' && !backLink.classList.contains('show')) renderHub();
  } catch (e) { console.error('extras.js', e); }
})();
