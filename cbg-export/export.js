(() => {
  "use strict";

  const panelId = "cbg-filter-json-export";
  const existing = document.getElementById(panelId);
  if (existing) {
    existing.scrollIntoView({ block: "nearest" });
    return;
  }

  function findListPage() {
    // Vue 2 keeps a reference to the mounted component on its root element.
    for (const element of document.querySelectorAll("body *")) {
      let vm = element.__vue__;
      while (vm && !vm._inactive) {
        if (vm.$route?.name === "productList" && vm.$refs?.roleList &&
            typeof vm.getSearchParams === "function" && typeof vm.handleAjax === "function") {
          return vm;
        }
        vm = vm.$parent;
      }
    }
    throw new Error("未找到角色列表。请确认商品已显示；如页面已改版，需要更新扩展。");
  }

  // Same identifier priority as app/domain.ts, for both lists and saved details.
  function listing(item) {
    const server = String(item?.serverid ?? item?.server_id ?? "");
    const order = String(item?.game_ordersn || item?.ordersn || item?.equip_sn || "");
    if (!/^\d+$/.test(server) || !/^[\w-]+$/.test(order)) {
      throw new Error("缺少有效的服务器 ID 或商品编号。");
    }
    return { server, order, key: server + "~" + order };
  }

  function detailLink(page, item) {
    const { server, order, key } = listing(item);
    const route = page.$router.resolve({ name: "productDetail", params: { serverId: server, ordersn: order } });
    const url = new URL(route.href, location.href);
    if (url.origin !== location.origin || url.pathname !== `/cgi/mweb/equip/${server}/${order}`) {
      throw new Error("详情链接与商品编号不匹配，请检查网站路由是否有变化。");
    }
    return { server, order, url: url.href, key };
  }

  function readPage(page, number, signal) {
    // handleAjax merges the page's current getSearchParams(number) and selects
    // the same search API as the site's scroll handler, without moving the UI.
    signal.throwIfAborted();
    const request = page.handleAjax({}, number);
    return new Promise((resolve, reject) => {
      function cancel() {
        reject(signal.reason);
        request.abort?.();
      }
      signal.addEventListener("abort", cancel, { once: true });
      Promise.resolve(request).then(resolve, () => reject(new Error("列表请求失败，请检查登录状态或稍后重试。")))
        .finally(() => signal.removeEventListener("abort", cancel));
    });
  }

  function assertResponse(data, label) {
    if (!data || typeof data !== "object" || (data.status != null && Number(data.status) !== 1)) {
      const reason = data?.msg || data?.errmsg || data?.error_msg;
      throw new Error(label + "未成功" + (typeof reason === "string" ? "：" + reason.slice(0, 160) : "，请查看藏宝阁页面。"));
    }
  }

  function record(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validateInventory(desc) {
    if (!record(desc) || !record(desc.inventory)) throw new Error("详情缺少御魂库存 inventory。");
    if (!record(desc.heroes ?? {})) throw new Error("式神记录格式无效。");
    for (const [id, item] of Object.entries(desc.inventory)) {
      if (!record(item) || (item.uuid && item.uuid !== id) ||
          !Number.isInteger(item.pos) || item.pos < 1 || item.pos > 6 ||
          !item.name || !Number.isFinite(item.suitid) ||
          !Array.isArray(item.attrs) || !item.attrs.length ||
          !item.attrs.every(pair => Array.isArray(pair) && Number.isFinite(parseFloat(pair[1]))) ||
          !Array.isArray(item.rattr) || !item.rattr.every(Array.isArray)) {
        throw new Error("御魂记录缺少有效属性或位置。");
      }
    }
  }

  // Check new responses and existing exports identically. Never reserialize the response.
  function parseDetail(raw, link) {
    let data;
    try { data = JSON.parse(raw.replace(/^\uFEFF/, "")); } catch { throw new Error("详情没有返回 JSON，请检查登录或验证提示。"); }
    if (link && Number(data?.status) !== 1 && /(?:商品|物品|角色|装备).{0,8}(?:已下架|已售出|不存在)/.test(data?.msg ?? "")) {
      return null;
    }
    assertResponse(data, "详情请求");
    if (data.status !== 1 && data.status !== "1") throw new Error("详情缺少有效的成功状态。");
    const equip = data.equip ?? data.equip_data;
    const { server, key } = listing(equip);
    if (link && key !== link.key) {
      throw new Error("详情返回的账号与列表不一致，未保存。");
    }
    let role = equip.equip_desc;
    if (typeof role === "string") {
      try { role = JSON.parse(role); } catch { throw new Error("账号描述 equip_desc 不是有效的 JSON。"); }
    }
    validateInventory(role);
    // Never use seller/user IDs, nicknames or rounded numeric IDs as role keys.
    const roleId = [role.roleid, role.role_id, equip.roleid, equip.role_id]
      .find(id => (typeof id === "string" || Number.isSafeInteger(id)) && /^[1-9]\d*$/.test(String(id)));
    return { key, roleKey: roleId == null ? null : server + "~" + roleId, roleId };
  }

  async function readDetail(link, signal) {
    const response = await fetch("/cgi/api/get_equip_detail?client_type=h5", {
      method: "POST",
      credentials: "same-origin",
      referrer: link.url,
      body: new URLSearchParams({ serverid: link.server, ordersn: link.order }),
      signal
    });
    if (!response.ok) throw new Error("详情请求返回 HTTP " + response.status);
    const raw = await response.text();
    const detail = parseDetail(raw, link);
    return detail && { ...detail, raw };
  }

  async function savedKeys(directory, signal, progress) {
    const listings = new Set(), roles = new Set();
    let scanned = 0, invalid = 0;
    for await (const handle of directory.values()) {
      signal.throwIfAborted();
      if (handle.kind !== "file" ||
          !/^(?:cbg~\d+~[\w-]+(?:~role~\d+)?(?:~copy~\d+)?|yys_藏宝阁_.+)\.json$/i.test(handle.name)) continue;
      progress({ count: 0, message: `正在校验已有文件，第 ${++scanned} 个…` });
      // I/O failures must stop the run, not turn unreadable files into cache misses.
      const raw = await (await handle.getFile()).text();
      signal.throwIfAborted();
      try {
        const detail = parseDetail(raw);
        listings.add(detail.key);
        if (detail.roleKey) roles.add(detail.roleKey);
      } catch {
        invalid++;
      }
    }
    return { listings, roles, invalid };
  }

  async function save(directory, link, detail, signal) {
    const suffix = detail.roleId ? "~role~" + detail.roleId : "";
    const stem = "cbg~" + link.key + suffix;
    // A corrupt or misnamed file can still contain valuable data. Leave it untouched.
    let handle;
    for (let copy = 0; ; copy++) {
      signal.throwIfAborted();
      const name = stem + (copy ? "~copy~" + copy : "") + ".json";
      handle = await directory.getFileHandle(name, { create: true });
      if (!(await handle.getFile()).size) break;
    }
    const writer = await handle.createWritable();
    try {
      signal.throwIfAborted();
      await writer.write(detail.raw);
      signal.throwIfAborted();
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
  }

  async function run(page, directory, target, signal, progress) {
    const context = () => JSON.stringify([location.href, page.getSearchParams(1)]);
    const start = context();
    function check() {
      signal.throwIfAborted();
      if (page._inactive || !page.$el.isConnected || context() !== start) {
        throw new Error("筛选、排序或页面已改变，请从当前筛选重新开始。");
      }
    }
    const seen = await savedKeys(directory, signal, progress);
    const pages = new Set();
    let count = 0, duplicates = 0, unavailable = 0;
    for (let number = 1; ; number++) {
      check();
      progress({ number, count, duplicates, message: "正在读取筛选结果…" });
      const timed = () => AbortSignal.any([signal, AbortSignal.timeout(45000)]);
      const data = await readPage(page, number, timed());
      check();
      assertResponse(data, "列表请求");
      const items = data.result ?? data.equip_list;
      if (!Array.isArray(items)) throw new Error("列表响应中没有商品数组，请检查登录状态或页面版本。");
      const links = items.map(item => detailLink(page, item));
      const flag = data.paging?.is_last_page ?? data.is_last_page;
      const total = Number(data.paging?.total_pages ?? data.pager?.total_pages);
      const last = [true, 1, "1"].includes(flag) || (total > 0 && number >= total);
      if (!links.length) {
        if ([false, 0, "0"].includes(flag) && total > number) throw new Error("这一页为空，但网易仍标有后续页，请稍后重试。");
        return { count, duplicates, unavailable, invalid: seen.invalid, end: true };
      }
      const signature = JSON.stringify(links.map(link => link.key));
      if (!last && !(total >= number) && pages.has(signature)) throw new Error("网易重复返回同一页，已停止，尚未确认到达末页。");
      pages.add(signature);
      for (const link of links) {
        check();
        if (seen.listings.has(link.key)) { duplicates++; continue; }
        progress({ number, count, duplicates, link, message: "正在读取商品详情…" });
        const detail = await readDetail(link, timed());
        check();
        if (!detail) {
          seen.listings.add(link.key);
          unavailable++;
          continue;
        }
        const role = detail.roleKey;
        if (role && seen.roles.has(role)) {
          seen.listings.add(link.key);
          duplicates++;
          continue;
        }
        await save(directory, link, detail, signal);
        seen.listings.add(link.key);
        if (role) seen.roles.add(role);
        count++;
        progress({ number, count, duplicates, link, message: "已写入 JSON" });
        if (count === target) return { count, duplicates, unavailable, invalid: seen.invalid, end: false };
      }
      if (last) return { count, duplicates, unavailable, invalid: seen.invalid, end: true };
    }
  }

  const host = document.createElement("div");
  host.id = panelId;
  host.style.cssText = "position:fixed;bottom:20px;right:16px;z-index:2147483647";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    section{box-sizing:border-box;width:min(330px,92vw);padding:16px;background:#fff;color:#20252a;border:1px solid #aebbc6;border-radius:10px;box-shadow:0 4px 20px #0002;font:14px/1.5 system-ui,sans-serif}
    header,footer,label{display:flex;align-items:center;gap:8px} header{justify-content:space-between;font-size:16px}
    label{margin:12px 0}input{width:85px;padding:3px}button{cursor:pointer;padding:4px 10px}button:disabled{cursor:default}
    p{margin:8px 0 0;overflow-wrap:anywhere} a{display:block;color:#075f92;overflow-wrap:anywhere}
  </style><section><header><strong>导出筛选结果</strong><button id="close">关闭</button></header>
    <label>本次新增账号数 <input id="count" type="number" min="1" step="1" value="10"></label>
    <footer><button id="start">选择目录并开始</button><button id="stop" disabled>停止</button></footer>
    <p id="state" role="status"></p><a id="link" target="_blank" rel="noopener noreferrer"></a></section>`;
  document.body.append(host);
  const ui = id => root.getElementById(id);
  let controller;
  ui("close").onclick = () => host.remove();
  ui("stop").onclick = () => controller?.abort();
  ui("start").onclick = async () => {
    const target = ui("count").valueAsNumber;
    if (!Number.isSafeInteger(target) || target < 1) { ui("state").textContent = "请输入正整数。"; return; }
    controller = new AbortController();
    const signal = controller.signal;
    ui("start").disabled = ui("count").disabled = ui("close").disabled = true;
    ui("stop").disabled = false;
    let count = 0;
    ui("link").removeAttribute("href");
    ui("link").textContent = "";
    try {
      const page = findListPage();
      const type = page.getSearchParams(1).search_type;
      if (type && type !== "role") throw new Error("请先打开角色筛选结果。");
      const directory = await window.showDirectoryPicker({ mode: "readwrite", id: "cbg-role-exports" });
      await navigator.locks.request("cbg-filter-json-export", { ifAvailable: true }, async lock => {
        if (!lock) throw new Error("另一个藏宝阁标签正在导出。");
        const result = await run(page, directory, target, signal, status => {
          count = status.count;
          ui("state").textContent = status.number
            ? `第 ${status.number} 页 · 已新增 ${count}/${target} · 重复 ${status.duplicates}。 ${status.message}`
            : status.message;
          if (status.link) {
            ui("link").href = status.link.url;
            ui("link").textContent = status.link.url;
          }
        });
        ui("state").textContent = (result.end ? "已到筛选末页" : "已达到目标数量") +
          `。新增 ${result.count}/${target}，跳过重复 ${result.duplicates}、失效商品 ${result.unavailable}。` +
          (result.invalid ? ` 已忽略 ${result.invalid} 个无效文件，未覆盖非空原件。` : "");
      });
    } catch (error) {
      const reason = error.name === "AbortError" ? "已取消" : error.message || String(error);
      ui("state").textContent = `已停止。本次已新增 ${count}/${target}。 ${reason}`;
    } finally {
      controller = null;
      ui("start").disabled = ui("count").disabled = ui("close").disabled = false;
      ui("stop").disabled = true;
    }
  };
})();
