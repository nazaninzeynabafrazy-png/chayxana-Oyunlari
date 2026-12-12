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


    /* 6. Profile: one Compete tab with Battles, Tournaments, League and Clan */
    var PX = {
      en: { compete: 'Compete', battles: 'Battles', tournaments: 'Tournaments', league: 'League', clan: 'Clan', open: 'Open', wl: 'Won - lost', won: 'Won / played', none: 'Nothing yet.', notJoined: 'Not in the league yet. Open the League to join.', noClan: 'You are not in a clan yet.', members: 'members', winsWeek: 'wins this week', loading: '...', offline: 'Cannot reach the server.', pts: 'pts' },
      fa: { compete: 'رقابت', battles: 'نبردها', tournaments: 'مسابقه‌ها', league: 'لیگ', clan: 'قبیله', open: 'باز کن', wl: 'برد - باخت', won: 'برده / انجام‌شده', none: 'هنوز چیزی نیست.', notJoined: 'هنوز در لیگ نیستی. لیگ را باز کن و عضو شو.', noClan: 'هنوز در قبیله‌ای نیستی.', members: 'عضو', winsWeek: 'برد در این هفته', loading: '...', offline: 'به سرور وصل نشد.', pts: 'امتیاز' },
      azb: { compete: 'یاریش', battles: 'ساواشلار', tournaments: 'تورنیرلر', league: 'لیقا', clan: 'قبیله', open: 'آچ', wl: 'اوتما - اوتولما', won: 'اوتولان / اوینانان', none: 'هله هئچ نه یوخدور.', notJoined: 'هله لیقادا دئییلسن. لیقانی آچ و قوشول.', noClan: 'هله بیر قبیله‌ده دئییلسن.', members: 'عضو', winsWeek: 'بو هفته اوتما', loading: '...', offline: 'سروره باغلانا بیلمدی.', pts: 'بال' }
    };
    var pfX = function (k) { var t = PX[APP_LANG] || PX.en; return t[k] != null ? t[k] : PX.en[k]; };
    var cmpCard = function (id, icon, title, inner, game) {
      return '<div class="pf-row" id="' + id + '" style="cursor:default;display:block;"><div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;"><div class="pf-ic">' + icon + '</div><div class="pf-nm">' + title + '</div>' +
        '<button class="pfOpen" data-g="' + game + '" type="button" style="border:0;border-radius:8px;background:#2b7cff;color:#fff;padding:7px 14px;font-size:13px;cursor:pointer;">' + pfX('open') + '</button></div>' +
        '<div class="pfIn" style="font-size:13px;line-height:1.7;">' + inner + '</div></div>';
    };
    var cmpBody = function () {
      var b = btState(), rk = btRank(b.pts), hist = b.hist || [];
      var recent = function (kind) {
        return hist.filter(function (h) { return h.t === kind; }).slice(0, 3).map(function (h) {
          return '<div style="opacity:.85;">' + btEsc(BT.gameLabel[h.g] || h.g) + ' · ' + btEsc(h.r) + (h.gems ? ' · 💎 ' + h.gems : '') + ' · ' + btEsc(h.d || '') + '</div>';
        }).join('') || '<div style="opacity:.7;">' + pfX('none') + '</div>';
      };
      return cmpCard('pfcB', '⚔️', pfX('battles'), '<b>🎖️ ' + rk.name + '</b> · ' + b.pts + ' · ' + pfX('wl') + ': <b>' + (b.bw | 0) + ' - ' + (b.bl | 0) + '</b>' + recent('battle'), 'battles') +
        cmpCard('pfcT', '🏆', pfX('tournaments'), pfX('won') + ': <b>' + (b.tw | 0) + ' / ' + (b.tp | 0) + '</b> · 🏆 ' + (b.cups | 0) + recent('tour'), 'tournaments') +
        cmpCard('pfcL', '🏅', pfX('league'), pfX('loading'), 'league') +
        cmpCard('pfcC', '🛡️', pfX('clan'), pfX('loading'), 'clans');
    };
    var cmpLeague = function () {
      var box = document.querySelector('#pfcL .pfIn'); if (!box) return;
      if (!lgNick()) { box.textContent = pfX('notJoined'); return; }
      Promise.all(LG.types.map(function (ty) {
        return fetch(LG.url + '/table?type=' + ty + '&pid=' + lgPid(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      })).then(function (res) {
        var el = document.querySelector('#pfcL .pfIn'); if (!el) return;
        var lines = res.map(function (j, i) {
          if (!j || !j.players) return '';
          var me = j.players.find(function (p) { return p.me; });
          return me ? '<div>' + lgT(LG.types[i]) + ': <b>#' + me.pos + '</b> · ' + me.total + ' ' + pfX('pts') + '</div>' : '';
        }).join('');
        el.innerHTML = '<b>' + btEsc(lgNick()) + '</b>' + (lines || '<div style="opacity:.7;">' + pfX('offline') + '</div>');
      });
    };
    var cmpClan = function () {
      var box = document.querySelector('#pfcC .pfIn'); if (!box) return;
      clanApi('me').then(function (me) {
        var el = document.querySelector('#pfcC .pfIn'); if (!el) return;
        if (!me) { el.textContent = pfX('offline'); return; }
        if (me.clan) el.innerHTML = '<b>' + btEsc(me.clan.name) + '</b><div>' + me.clan.members + ' ' + pfX('members') + ' · ' + me.clan.wins + ' ' + pfX('winsWeek') + '</div>';
        else el.textContent = pfX('noClan');
      }).catch(function () { var el = document.querySelector('#pfcC .pfIn'); if (el) el.textContent = pfX('offline'); });
    };
    var rp = renderProfile;
    renderProfile = function () {
      if (PF.tab === 'battles') PF.tab = 'compete';
      rp();
      try {
        var tb = view.querySelector('.pf-tabs button[data-t="battles"]');
        if (tb) { tb.dataset.t = 'compete'; tb.textContent = pfX('compete'); if (PF.tab === 'compete') tb.classList.add('on'); }
        if (PF.tab === 'compete') {
          var body = document.getElementById('pfBody');
          if (body) {
            body.innerHTML = cmpBody();
            body.querySelectorAll('.pfOpen').forEach(function (b) { b.addEventListener('click', function () { openGame(b.dataset.g); }); });
            cmpLeague(); cmpClan();
          }
        }
      } catch (e) {}
    };

    if (typeof backLink !== 'undefined' && !backLink.classList.contains('show')) renderHub();
  } catch (e) { console.error('extras.js', e); }
})();
