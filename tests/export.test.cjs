const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { decode } = require("../app/domain.ts");
const script = fs.readFileSync(path.join(__dirname, "../cbg-export/export.js"), "utf8");

function account(order, desc = { roleid: order, inventory: {} }) {
  return { status: 1, equip: { serverid: 9, game_ordersn: order, equip_desc: desc } };
}

// Run the actual injected script and its Start button with a simulated list,
// detail service and output directory. No accounts or login state are needed.
function fixture(pages, details = {}) {
  const files = new Map(), pageCalls = [], detailCalls = [], controls = new Map();
  const ui = id => {
    if (!controls.has(id)) controls.set(id, { removeAttribute() {} });
    return controls.get(id);
  };
  const host = { style: {}, attachShadow: () => ({ getElementById: ui }) };
  const directory = {
    async *values() {
      for (const name of files.keys()) yield await this.getFileHandle(name);
    },
    async getFileHandle(name) {
      let pending;
      return {
        kind: "file", name, getFile: async () => new Blob([files.get(name) ?? ""]),
        createWritable: async () => ({
          write: async data => { pending = data; },
          close: async () => files.set(name, pending),
          abort: async () => {}
        })
      };
    }
  };
  const page = {
    $route: { name: "productList" }, $refs: { roleList: {} }, $el: { isConnected: true },
    $router: { resolve: ({ params }) => ({ href: "/cgi/mweb/equip/" + params.serverId + "/" + params.ordersn }) },
    getSearchParams: number => ({ search_type: "role", full_ssr: 1, page: number }),
    handleAjax: async (params, number) => {
      pageCalls.push(number);
      const items = pages[number - 1];
      assert.ok(items, "requested a page past the end");
      return { status: 1, result: items.map(order => typeof order === "object" ? order : { serverid: 9, game_ordersn: order }),
        paging: { is_last_page: number === pages.length, total_pages: pages.length } };
    }
  };
  const ctx = {
    URL, URLSearchParams, AbortController, AbortSignal, location: new URL("https://yys.cbg.163.com/cgi/mweb/pl"),
    document: { getElementById: () => null, querySelectorAll: () => [{ __vue__: page }],
      createElement: () => host, body: { append() {} } },
    window: { showDirectoryPicker: async () => directory },
    navigator: { locks: { request: async (_name, _opts, cb) => cb({}) } },
    fetch: async (url, options) => {
      const order = options.body.get("ordersn");
      assert.equal(url, "/cgi/api/get_equip_detail?client_type=h5");
      assert.equal(options.method, "POST");
      const server = options.body.get("serverid");
      assert.equal(options.body.toString(), "serverid=" + server + "&ordersn=" + order);
      assert.equal(options.referrer, "https://yys.cbg.163.com/cgi/mweb/equip/" + server + "/" + order);
      detailCalls.push(order);
      const item = details[order] ?? account(order);
      return { ok: true, text: async () => typeof item === "string" ? item : JSON.stringify(item) };
    }
  };
  vm.runInNewContext(script, ctx);
  const start = async n => {
    ui("count").valueAsNumber = n;
    await ui("start").onclick();
    return ui("state").textContent;
  };
  return { files, pageCalls, detailCalls, page, start, directory, ui };
}

test("pages in order, keeps original response and stops immediately at the target", async () => {
  const f = fixture([["11", "11"], ["11", "22", "33"], ["44"]]);
  assert.match(await f.start(2), /已达到目标数量。新增 2\/2/);
  assert.deepEqual(f.pageCalls, [1, 2]);
  assert.deepEqual(f.detailCalls, ["11", "22"]);
  assert.equal(JSON.parse(f.files.get("cbg~9~22~role~22.json")).equip.game_ordersn, "22");
  assert.match(await f.start(5), /已到筛选末页。新增 2\/5/);
  assert.deepEqual(f.detailCalls, ["11", "22", "33", "44"]);
});

test("recognizes a relisted role, skips a removed listing and exhausts the results", async () => {
  const f = fixture([["100", "101"], ["102", "103"]], {
    "101": account("101", '{"role_id":"100","inventory":{}}'),
    "102": { status: 0, msg: "商品已下架" }
  });
  assert.match(await f.start(9), /新增 2\/9，跳过重复 1、失效商品 1/);
  assert.equal(f.files.size, 2);
});

test("invalid details do not count, and a retry only downloads the missing account", async () => {
  const details = { "2": "<html>登录</html>" };
  const f = fixture([["1", "2"]], details);
  assert.match(await f.start(2), /已停止。本次已新增 1\/2/);
  delete details["2"];
  assert.match(await f.start(1), /已达到目标数量/);
  assert.deepEqual(f.detailCalls, ["1", "2", "2"]);
});

test("rejects service errors, missing data and a detail that belongs to another listing", async () => {
  for (const detail of [{ status: 2, msg: "请登录" }, { status: 1, equip: {} },
    account("other"), { equip: account("1").equip }, { ...account("1"), status: null },
    account("1", "{bad"), account("1", { heroes: {} }), account("1", { inventory: [] }),
    account("1", { inventory: {}, heroes: [] }), account("1", { inventory: { invalid: {} } })]) {
    const f = fixture([["1"]], { "1": detail });
    assert.match(await f.start(1), /已停止。本次已新增 0\/1/);
    assert.equal(f.files.size, 0);
  }
});

test("stops if the user changes the filter while a page is in flight", async () => {
  const f = fixture([["1"]]);
  const load = f.page.handleAjax;
  f.page.handleAjax = (...args) => {
    f.page.getSearchParams = () => ({ search_type: "role", full_ssr: 0 });
    return load(...args);
  };
  assert.match(await f.start(1), /筛选、排序或页面已改变/);
  assert.equal(f.detailCalls.length, 0);
});

test("validates alternate server and order fields, including absent identifiers", async () => {
  const equip_desc = { inventory: {} };
  for (const ids of [{ server_id: 10, ordersn: "11" }, { server_id: 9, ordersn: "22" },
    { server_id: 9, equip_sn: "22" }, { server_id: 9 }, { ordersn: "11" }]) {
    const f = fixture([["11"]], { "11": { status: "1", equip_data: { ...ids, equip_desc } } });
    assert.match(await f.start(1), /不一致|缺少有效的服务器/);
    assert.equal(f.files.size, 0);
  }
});

test("alternate fields and encoded inventory survive export and actual library decoding", async () => {
  const item = { uuid: "s1", pos: 1, name: "火灵", suitid: 300001,
    attrs: [["攻击", "104.00"], ["速度", "2.70"]], rattr: [["speedAdditionVal", 0.9]] };
  const desc = { inventory: { s1: item }, role_id: "9007199254740993" };
  const raw = JSON.stringify({ status: "1", equip_data: { server_id: 12, ordersn: "A-1",
    equip_sn: "secondary", equip_desc: JSON.stringify(desc) } }, null, 2) + "\r\n";
  const f = fixture([[{ server_id: 12, ordersn: "A-1" }]], { "A-1": raw });
  assert.match(await f.start(1), /新增 1\/1/);
  const output = f.files.get("cbg~12~A-1~role~9007199254740993.json");
  assert.equal(output, raw);
  const listing = decode(Buffer.from(output), 0);
  assert.deepEqual([listing.server, listing.order, listing.role, listing.souls[0].id],
    ["12", "A-1", desc.role_id, "s1"]);
  for (const invalid of [{ uuid: "s2" }, { pos: 7 }, { rattr: [null] },
    { attrs: [["攻击", "104.00"], ["速度", "?"]] }]) {
    const detail = account("11", { inventory: { s1: { ...item, ...invalid } } });
    const bad = fixture([["11"]], { "11": detail });
    assert.match(await bad.start(1), /御魂记录/);
    assert.equal(bad.files.size, 0);
  }
});

test("indexes Magic Cube files by content including BOM, timestamp fallback and role relists", async () => {
  const f = fixture([["11", "12", "13", "14"]], { "13": account("13", { inventory: {}, role_id: "11" }) });
  f.files.set("yys_藏宝阁_20261212_205155.json", "\uFEFF" + JSON.stringify(account("11")));
  f.files.set("yys_藏宝阁__.json", JSON.stringify(account("12")));
  f.files.set("ref-ignore.json", JSON.stringify(account("14")));
  f.files.set("notes.json", "not an export");
  const msg = await f.start(1);
  assert.match(msg, /新增 1\/1，跳过重复 3/);
  assert.doesNotMatch(msg, /无效文件/);
  assert.deepEqual(f.detailCalls, ["13", "14"]);
});

test("retry after corruption keeps nonempty originals and recognizes recovered copies", async () => {
  const f = fixture([["11", "12", "13"]]);
  const broken = "cbg~9~11~role~11.json", copy = "cbg~9~11~role~11~copy~1.json";
  f.files.set(broken, "{truncated");
  f.files.set(copy, JSON.stringify(account("11", "{bad")));
  f.files.set("cbg~9~12~role~12.json", "");
  f.files.set("yys_藏宝阁_20261212_205155.json", JSON.stringify(account("13", { heroes: {} })));
  assert.match(await f.start(3), /新增 3\/3.*忽略 4 个无效文件/);
  assert.equal(f.files.get(broken), "{truncated");
  assert.equal(f.files.get(copy), JSON.stringify(account("11", "{bad")));
  assert.deepEqual(JSON.parse(f.files.get("cbg~9~11~role~11~copy~2.json")), account("11"));
  assert.deepEqual(JSON.parse(f.files.get("cbg~9~12~role~12.json")), account("12"));
  assert.match(await f.start(3), /新增 0\/3，跳过重复 3/);
  assert.deepEqual(f.detailCalls, ["11", "12", "13"]);
});

test("a misnamed file can only suppress the listing and role in its contents", async () => {
  const f = fixture([["11", "22"]]);
  f.files.set("cbg~9~11~role~11.json", JSON.stringify(account("22")));
  assert.match(await f.start(2), /新增 1\/2，跳过重复 1/);
  assert.deepEqual(f.detailCalls, ["11"]);
  assert.deepEqual(JSON.parse(f.files.get("cbg~9~11~role~11.json")), account("22"));
});

test("local file errors and cancellation during scanning stop before any request", async () => {
  for (const cancel of [true, false]) {
    const f = fixture([["11"]]);
    f.directory.values = async function* () {
      yield { name: "cbg~9~11.json", kind: "file", getFile: async () => ({
        text: async () => {
          if (!cancel) throw new Error("目录读取失败");
          f.ui("stop").onclick();
          return "";
        }
      }) };
    };
    assert.match(await f.start(1), cancel ? /已取消/ : /目录读取失败/);
    assert.deepEqual(f.pageCalls, []);
    assert.equal(f.files.size, 0);
  }
});
