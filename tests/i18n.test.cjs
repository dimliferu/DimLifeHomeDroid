// Localization guards: the English catalogue is the key set; Russian, Brazilian Portuguese and Arabic
// must translate every key without changing placeholders. Migrated screens must not carry
// hardcoded UI text. See docs/i18n.md.
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const EN = path.join(root, "app/src/main/res/values/strings.xml");
const PT = path.join(root, "app/src/main/res/values-pt-rBR/strings.xml");
const RU = path.join(root, "app/src/main/res/values-ru/strings.xml");
const AR = path.join(root, "app/src/main/res/values-ar/strings.xml");

function read(file) {
  return fs.readFileSync(file, "utf8");
}

/** name -> raw XML body, for <string> and each <plurals> item. */
function catalog(xml) {
  const strings = new Map();
  const plurals = new Map();
  for (const m of xml.matchAll(/<string name="([^"]+)"(?:\s[^>]*)?>([\s\S]*?)<\/string>/g)) {
    strings.set(m[1], m[2]);
  }
  for (const m of xml.matchAll(/<plurals name="([^"]+)">([\s\S]*?)<\/plurals>/g)) {
    const items = new Map();
    for (const i of m[2].matchAll(/<item quantity="([^"]+)">([\s\S]*?)<\/item>/g)) items.set(i[1], i[2]);
    plurals.set(m[1], items);
  }
  return { strings, plurals };
}

/** Stable argument positions and conversion types, independent of sentence order. */
function placeholders(body) {
  const tokens = body.matchAll(/%%|%(?:(\d+)\$)?[-#+ 0,(]*\d*(?:\.\d+)?([tT][a-zA-Z]|[a-zA-Z])/g);
  const signature = [];
  for (const [token, position, conversion] of tokens) {
    if (token === "%%") continue;
    assert.ok(position, `format token ${token} needs an argument position`);
    signature.push(`${position}:${conversion}`);
  }
  return signature.sort();
}

function assertPluralCatalog(source, translation, locale) {
  const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
  assert.deepEqual([...translation.keys()].sort(), [...source.keys()].sort());
  for (const [key, forms] of translation) {
    assert.ok(forms.has("other"), `${key} needs an other form`);
    const sourceForms = source.get(key);
    for (const [quantity, body] of forms) {
      assert.ok(categories.includes(quantity), `${key}.${quantity} is not a plural category for ${locale}`);
      assert.ok(body.trim().length > 0, `${key}.${quantity} is empty`);
      assert.deepEqual(placeholders(body), placeholders(sourceForms.get(quantity) ?? sourceForms.get("other")),
        `${key}.${quantity} changed its placeholders`);
    }
  }
}

test("format guards track argument types and allow reordering", () => {
  assert.deepEqual(placeholders("%2$d de %1$s %%"), placeholders("%1$s (%2$d%%)"));
  assert.notDeepEqual(placeholders("%1$d"), placeholders("%1$s"));
  assert.throws(() => placeholders("%d"), /needs an argument position/);
});

test("plural guards allow locale-specific forms and require a fallback", () => {
  const en = catalog('<plurals name="count"><item quantity="one">%1$d item</item><item quantity="other">%1$d items</item></plurals>').plurals;
  const pl = catalog('<plurals name="count"><item quantity="few">%1$d rzeczy</item><item quantity="other">%1$d rzeczy</item></plurals>').plurals;
  assert.doesNotThrow(() => assertPluralCatalog(en, pl, "pl"));
  assert.throws(() => assertPluralCatalog(en, pl, "en"), /not a plural category/);
  pl.get("count").set("few", "%1$s rzeczy");
  assert.throws(() => assertPluralCatalog(en, pl, "pl"), /changed its placeholders/);
  pl.get("count").delete("other");
  assert.throws(() => assertPluralCatalog(en, pl, "pl"), /needs an other form/);
});

test("Portuguese translates every English string", () => {
  const en = catalog(read(EN)).strings;
  const pt = catalog(read(PT)).strings;
  const missing = [...en.keys()].filter((k) => !pt.has(k));
  const extra = [...pt.keys()].filter((k) => !en.has(k));
  assert.deepEqual(missing, [], `missing pt-BR strings: ${missing.join(", ")}`);
  assert.deepEqual(extra, [], `unknown pt-BR strings: ${extra.join(", ")}`);
  for (const [key, body] of pt) {
    assert.ok(body.trim().length > 0, `${key} is empty`);
    assert.deepEqual(placeholders(body), placeholders(en.get(key)), `${key} changed its placeholders`);
  }
});

test("Portuguese plurals preserve arguments in the forms the locale uses", () => {
  assertPluralCatalog(catalog(read(EN)).plurals, catalog(read(PT)).plurals, "pt-BR");
});

test("Russian translates every English string", () => {
  const en = catalog(read(EN)).strings;
  const ru = catalog(read(RU)).strings;
  const missing = [...en.keys()].filter((k) => !ru.has(k));
  const extra = [...ru.keys()].filter((k) => !en.has(k));
  assert.deepEqual(missing, [], `missing ru strings: ${missing.join(", ")}`);
  assert.deepEqual(extra, [], `unknown ru strings: ${extra.join(", ")}`);
  for (const [key, body] of ru) {
    assert.ok(body.trim().length > 0, `${key} is empty`);
    assert.deepEqual(placeholders(body), placeholders(en.get(key)), `${key} changed its placeholders`);
  }
});

test("Russian plurals preserve arguments in the forms the locale uses", () => {
  assertPluralCatalog(catalog(read(EN)).plurals, catalog(read(RU)).plurals, "ru");
});

test("Russian app catalogue descriptions are wired into both app and dashboard", () => {
  const ids = ["jellyfin", "qbittorrent", "aria2", "prowlarr", "radarr", "sonarr", "seerr", "homeassistant", "immich", "adguard", "stalwart", "syncthing", "vaultwarden"];
  const activity = read(path.join(root, "app/src/main/java/dev/homedroid/AppsActivity.kt"));
  const dashboard = read(path.join(root, "app/src/main/assets/dashboard.html"));
  const russian = read(RU);
  for (const id of ids) {
    assert.ok(russian.includes(`name="apps_${id}_description"`), `missing Russian description for ${id}`);
    assert.ok(activity.includes(`R.string.apps_${id}_description`), `Android app library does not use localized description for ${id}`);
    const start = dashboard.indexOf(`  ${id}: {`);
    const ru = dashboard.indexOf("ru: {description:", start);
    const end = dashboard.indexOf("\n  },", start);
    assert.ok(start >= 0 && ru > start && end > ru, `dashboard has no Russian description for ${id}`);
  }
  assert.ok(dashboard.includes("moduleResourceCopy"), "dashboard module resource labels are not localized");
});

test("Russian Direct Share catalogue preserves every key and placeholder", () => {
  const source = read(path.join(root, "app/src/main/assets/direct-share.js"));
  const catalogue = (locale, nextLocale) => {
    const start = source.indexOf(`  ${locale}: {`);
    const end = source.indexOf(`  ${nextLocale}: {`, start);
    assert.ok(start >= 0 && end > start, `missing ${locale} Direct Share catalogue`);
    const entries = new Map();
    for (const match of source.slice(start, end).matchAll(/([A-Za-z][A-Za-z0-9]*): '((?:\\.|[^'])*)'/g)) {
      entries.set(match[1], match[2]);
    }
    return entries;
  };
  const en = catalogue("en", "'pt-BR'");
  const ru = catalogue("ru", "ar");
  assert.deepEqual([...ru.keys()].sort(), [...en.keys()].sort());
  const placeholders = (value) => (value.match(/\{[A-Za-z]+\}/g) || []).sort();
  for (const [key, value] of ru) {
    assert.deepEqual(placeholders(value), placeholders(en.get(key)), `${key} changed its placeholders`);
  }
});

test("Arabic translates every English string", () => {
  const en = catalog(read(EN)).strings;
  const ar = catalog(read(AR)).strings;
  const missing = [...en.keys()].filter((k) => !ar.has(k));
  const extra = [...ar.keys()].filter((k) => !en.has(k));
  assert.deepEqual(missing, [], `missing ar strings: ${missing.join(", ")}`);
  assert.deepEqual(extra, [], `unknown ar strings: ${extra.join(", ")}`);
  for (const [key, body] of ar) {
    assert.ok(body.trim().length > 0, `${key} is empty`);
    assert.deepEqual(placeholders(body), placeholders(en.get(key)), `${key} changed its placeholders`);
  }
});

test("Arabic plurals cover every category the locale uses", () => {
  const ar = catalog(read(AR)).plurals;
  assertPluralCatalog(catalog(read(EN)).plurals, ar, "ar");
  const categories = new Intl.PluralRules("ar").resolvedOptions().pluralCategories.sort();
  for (const [key, forms] of ar) assert.deepEqual([...forms.keys()].sort(), categories, `${key} needs every Arabic plural form`);
});

test("Arabic is laid out right to left with digits that can be typed elsewhere", () => {
  const manifest = read(path.join(root, "app/src/main/AndroidManifest.xml"));
  const core = read(path.join(root, "app/src/main/java/dev/homedroid/LocaleCore.kt"));
  assert.match(manifest, /android:supportsRtl="true"/);
  assert.match(core, /const val ARABIC_TAG = "ar-u-nu-latn"/);
  // Ports, addresses and commands stay in Western digits inside the Arabic copy too.
  for (const [key, body] of catalog(read(AR)).strings) assert.doesNotMatch(body, /[\u0660-\u0669]/, `${key} uses Arabic-Indic digits`);
});

test("navigation uses the target activity as the selected tab identity", () => {
  const sourceDir = path.join(root, "app/src/main/java/dev/homedroid");
  assert.match(read(path.join(sourceDir, "MobileUi.kt")), /val on = target == selected/);
  for (const activity of ["MainActivity", "AppsActivity", "SettingsActivity"]) {
    assert.ok(read(path.join(sourceDir, `${activity}.kt`)).includes(`design.page(${activity}::class.java,`));
  }
});

test("language preference only offers shipped catalogues", () => {
  const core = read(path.join(root, "app/src/main/java/dev/homedroid/LocaleCore.kt"));
  const config = read(path.join(root, "app/src/main/java/dev/homedroid/Config.kt"));
  assert.match(core, /val offered = listOf\(SYSTEM, RUSSIAN, ENGLISH, PORTUGUESE_BRAZIL, ARABIC\)/);
  assert.match(core, /const val DEFAULT = SYSTEM/);
  assert.match(core, /const val RUSSIAN = "ru"/);
  assert.match(config, /prefs\.getString\("language", LocaleCore\.DEFAULT\)/);
  assert.ok(fs.existsSync(PT), "values-pt-rBR/strings.xml is missing");
  assert.ok(fs.existsSync(RU), "values-ru/strings.xml is missing");
  assert.ok(fs.existsSync(AR), "values-ar/strings.xml is missing");
});

test("migrated screens carry no hardcoded UI text", () => {
  const migrated = fs.readFileSync(path.join(root, "tests/i18n-migrated.txt"), "utf8")
    .split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const hardcoded = [
    /\bdesign\.text\(\s*"[^"]/,
    /\bdesign\.button\(\s*"[^"]/,
    /\bdesign\.banner\([^,]+,[^,]+,\s*"[^"]/,
    /\bdesign\.listRow\([^,]+,\s*"[^"]/,
    /\bdesign\.switchRow\([^,]+,\s*"[^"]/,
    /\bdesign\.group\([^,]+,\s*"[^"]/,
    /\bdesign\.header\(\s*"[^"]/,
    /\bdesign\.state\([^,]+,\s*"[^"]/,
    /\bdesign\.actionTile\([^,]+,\s*"[^"]/,
    /\bdesign\.gaugeTile\([^,]+,\s*"[^"]/,
    /\bdesign\.snackbar\(\s*"[^"]/,
    /\bdesign\.sheet\(\s*"[^"]/,
    /\bdesign\.confirm\(\s*"[^"]/,
    /\bdesign\.choose\(\s*"[A-Za-z]/,
    /\bdesign\.page\(\s*"[A-Za-z]/,
    /\bdesign\.pill\(\s*"[A-Za-z]/,
    /\bdesign\.segmented\(\s*listOf\(\s*"[A-Za-z]/,
    /\bdesign\.field\([^,]+,\s*"[A-Za-z]/,
    /\bsetText\(\s*"[A-Za-z]/,
    /\bsetTitle\(\s*"[A-Za-z]/,
    /\bcontentDescription\s*=\s*"[A-Za-z]/,
  ];
  for (const file of migrated) {
    const source = read(path.join(root, file));
    for (const pattern of hardcoded) {
      const hit = source.match(pattern);
      assert.equal(hit, null, `${file} still has hardcoded UI text: ${hit && hit[0]}`);
    }
  }
});

test("website locale routes expose a scalable language selector", () => {
  const pages = [
    ["site/index.html", 'lang="en"', 'href="/pt-br/"'],
    ["site/faq/index.html", 'lang="en"', 'href="/pt-br/faq/"'],
    ["site/pt-br/index.html", 'lang="pt-BR"', 'href="/"'],
    ["site/pt-br/faq/index.html", 'lang="pt-BR"', 'href="/faq/"'],
    ["site/ru/index.html", 'lang="ru"', 'href="/"'],
    ["site/ru/faq/index.html", 'lang="ru"', 'href="/faq/"'],
    ["site/guides/getting-started/index.html", 'lang="en"', 'href="/ru/guides/getting-started/"'],
    ["site/ru/guides/getting-started/index.html", 'lang="ru"', 'href="/guides/getting-started/"'],
  ];
  for (const [file, language, alternate] of pages) {
    const html = read(path.join(root, file));
    assert.ok(html.includes(`<html ${language}`), `${file} has wrong document language`);
    assert.match(html, /class="nav-language"/, `${file} has no language selector`);
    assert.ok(html.includes(alternate), `${file} does not link to its alternate locale`);
  }
  const englishHome = read(path.join(root, "site/index.html"));
  const portugueseHome = read(path.join(root, "site/pt-br/index.html"));
  const russianHome = read(path.join(root, "site/ru/index.html"));
  assert.ok(englishHome.includes('href="/ru/" lang="ru"'));
  assert.ok(portugueseHome.includes('href="/ru/" lang="ru"'));
  assert.ok(russianHome.includes("Русский"));
  const sitemap = read(path.join(root, "site/sitemap.xml"));
  assert.ok(sitemap.includes("https://homedroid.seltiv.com/ru/"));
  assert.ok(sitemap.includes("https://homedroid.seltiv.com/ru/faq/"));
  assert.ok(sitemap.includes("https://homedroid.seltiv.com/ru/guides/getting-started/"));
  const englishFaq = read(path.join(root, "site/faq/index.html"));
  const portugueseFaq = read(path.join(root, "site/pt-br/faq/index.html"));
  assert.doesNotMatch(englishFaq, /Is Homedroid available in Portuguese/i);
  assert.doesNotMatch(portugueseFaq, /O Homedroid está disponível em português/i);
});
