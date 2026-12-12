/* extras part 2: photo from the gallery (profile picture and jigsaw picture). Add at the END of extras.js */
(function () {
  try {
    /* 7. Photo from the gallery: profile picture and jigsaw picture (kept only on this device) */
    var XT = { en: { photo: 'Choose photo from gallery', photoDel: 'Remove photo', photoNote: 'Your photo stays on this device only. It is never uploaded.', jigOwn: 'Use my own photo from the gallery', jigDel: 'Remove my photo', jigNote: 'Your photo stays on this device only.', myPhoto: 'My photo' },
    fa: { photo: 'انتخاب عکس از گالری', photoDel: 'حذف عکس', photoNote: 'عکس شما فقط روی همین دستگاه می‌ماند و هرگز آپلود نمی‌شود.', jigOwn: 'استفاده از عکس خودم از گالری', jigDel: 'حذف عکس من', jigNote: 'عکس شما فقط روی همین دستگاه می‌ماند.', myPhoto: 'عکس من' },
    azb: { photo: 'گالریدن شکیل سئچ', photoDel: 'شکلی سیل', photoNote: 'شکلین یالنیز بو آیگیتدا قالیر و هئچ واخت یوکلنمیر.', jigOwn: 'گالریدن اؤز شکلیمی ایشلت', jigDel: 'شکلیمی سیل', jigNote: 'شکلین یالنیز بو آیگیتدا قالیر.', myPhoto: 'منیم شکلیم' } };
    var pfX = function (k) { var t = XT[APP_LANG] || XT.en; return t[k] != null ? t[k] : XT.en[k]; };

    var xCrop = function (file, size, q, done) {
      var fr = new FileReader();
      fr.onerror = function () { done(null); };
      fr.onload = function () {
        var im = new Image();
        im.onerror = function () { done(null); };
        im.onload = function () {
          var s = Math.min(im.width, im.height), c = document.createElement('canvas');
          c.width = c.height = size;
          c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, size, size);
          done(c.toDataURL('image/jpeg', q));
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    };
    var xPhoto = function () { var p = safeGet('pf-photo', null); return (typeof p === 'string' && p.indexOf('data:image/') === 0) ? p : null; };
    var xChip = function (root) {
      var c = (root || document).querySelector('#profileChip'); if (!c) return;
      var p = xPhoto();
      if (p) { c.innerHTML = '<img alt="" src="' + p + '" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;">'; c.style.padding = '0'; c.style.overflow = 'hidden'; }
    };
    var rpl = renderPlayerLevelBar;
    renderPlayerLevelBar = function () { var bar = rpl(); try { xChip(bar); } catch (e) {} return bar; };
    var prc = profileRefreshChip;
    profileRefreshChip = function () { prc(); try { xChip(document); } catch (e) {} };

    var rp2 = renderProfile;
    renderProfile = function () {
      rp2();
      try {
        var p = xPhoto(), av = view.querySelector('.pf-av');
        if (av && p) av.innerHTML = '<span class="pf-crown">👑</span><img alt="" src="' + p + '" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;">';
        if (PF.tab === 'set') {
          var body = document.getElementById('pfBody');
          if (body) {
            var row = document.createElement('div');
            row.className = 'pf-row'; row.style.cssText = 'cursor:default;display:block;';
            row.innerHTML = '<button type="button" id="pfPhotoBtn" style="border:0;border-radius:8px;background:#2b7cff;color:#fff;padding:9px 16px;font-size:14px;cursor:pointer;">📷 ' + pfX('photo') + '</button> ' +
              (p ? '<button type="button" id="pfPhotoDel" style="border:1px solid #9bb8ea;border-radius:8px;background:#fff;color:#12306b;padding:9px 16px;font-size:14px;cursor:pointer;">' + pfX('photoDel') + '</button>' : '') +
              '<input type="file" id="pfPhotoIn" accept="image/*" style="display:none;"><div style="font-size:12px;opacity:.75;margin-top:8px;">' + pfX('photoNote') + '</div>';
            body.insertBefore(row, body.firstChild);
            var fi = document.getElementById('pfPhotoIn');
            document.getElementById('pfPhotoBtn').addEventListener('click', function () { fi.click(); });
            fi.addEventListener('change', function () {
              var f = fi.files && fi.files[0]; if (!f) return;
              xCrop(f, 160, 0.85, function (url) { if (!url) return; safeSet('pf-photo', url); profileRefreshChip(); renderProfile(); });
            });
            var del = document.getElementById('pfPhotoDel');
            if (del) del.addEventListener('click', function () {
              try { localStorage.removeItem('pf-photo'); } catch (e) {}
              var c = document.getElementById('profileChip'); if (c) { c.textContent = AVATARS[profileAv()]; c.style.padding = ''; }
              renderProfile();
            });
          }
        }
      } catch (e) {}
    };

    /* jigsaw: my own picture from the gallery */
    var jigOwnUse = function (url) {
      var i = JIG_IMAGES.findIndex(function (m) { return m.id === 'mine'; });
      var item = { id: 'mine', name: pfX('myPhoto'), make: function () { return url; } };
      if (i >= 0) JIG_IMAGES[i] = item; else JIG_IMAGES.push(item);
      delete jigImageCache.mine;
      JIG_CAT_OF.mine = 'mine';
      if (!JIG_CATS.some(function (c) { return c[0] === 'mine'; })) JIG_CATS.push(['mine', pfX('myPhoto')]);
    };
    var jigOwnDrop = function () {
      var i = JIG_IMAGES.findIndex(function (m) { return m.id === 'mine'; });
      if (i >= 0) JIG_IMAGES.splice(i, 1);
      delete JIG_CAT_OF.mine; delete jigImageCache.mine;
      for (var k = JIG_CATS.length - 1; k >= 0; k--) if (JIG_CATS[k][0] === 'mine') JIG_CATS.splice(k, 1);
      try { localStorage.removeItem('jig-custom'); } catch (e) {}
    };
    var savedJig = safeGet('jig-custom', null);
    if (typeof savedJig === 'string' && savedJig.indexOf('data:image/') === 0) jigOwnUse(savedJig);

    var jbp = jigBuildPicker;
    jigBuildPicker = function (row, activeId, onPick, stageKey) {
      jbp(row, activeId, onPick, stageKey);
      try {
        var has = JIG_IMAGES.some(function (m) { return m.id === 'mine'; });
        var box = document.createElement('div');
        box.style.cssText = 'margin:10px 0;';
        box.innerHTML = '<button type="button" class="btn jigOwnBtn">📷 ' + pfX('jigOwn') + '</button>' +
          (has ? ' <button type="button" class="btn ghost jigOwnDel">' + pfX('jigDel') + '</button>' : '') +
          '<input type="file" class="jigOwnIn" accept="image/*" style="display:none;"><div style="font-size:12px;opacity:.8;margin-top:4px;">' + pfX('jigNote') + '</div>';
        row.insertBefore(box, row.firstChild);
        var fi = box.querySelector('.jigOwnIn');
        box.querySelector('.jigOwnBtn').addEventListener('click', function () { fi.click(); });
        fi.addEventListener('change', function () {
          var f = fi.files && fi.files[0]; if (!f) return;
          xCrop(f, 900, 0.85, function (url) {
            if (!url) return;
            safeSet('jig-custom', url); jigOwnUse(url);
            jigCatSel = 'mine'; safeSet('jig-cat', 'mine');
            if (row._refresh) row._refresh();
            var b = Array.from(row.querySelectorAll('.diff-btn')).find(function (x) { return x.querySelector('img') && x.textContent.indexOf(pfX('myPhoto')) >= 0; });
            if (b) b.click();
          });
        });
        var d = box.querySelector('.jigOwnDel');
        if (d) d.addEventListener('click', function () { jigOwnDrop(); jigCatSel = 'all'; safeSet('jig-cat', 'all'); if (row._refresh) row._refresh(); d.remove(); });
      } catch (e) {}
    };
    if (typeof backLink !== 'undefined' && !backLink.classList.contains('show')) renderHub();
  } catch (e) { console.error('extras part 2', e); }
})();
