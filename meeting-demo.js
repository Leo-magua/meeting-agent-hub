"use strict";

// The live mock uses the same roster and source records as the transcript demo.
((roster) => {
  const turns = [
    { time: "21:36", speaker: "主持人", text: "开始过移动端 2.8 的上线条件，先看看昨天的发版清单。" },
    { time: "21:37", speaker: "产品", text: "登录和支付的关键回归在清单里标了通过。要把它写进发版记录，还需要能追到测试报告。" },
    { time: "21:38", speaker: "产品", text: "发版清单写闪退修复已进 RC2。刚看到研发群里说 RC2 是合入前打的，客服现在该同步哪个版本？" },
    { time: "21:39", speaker: "主持人", text: "本次灰度上限确定为 5%，先把这个决定写进发版清单。" },
    { time: "21:40", speaker: "产品", text: "如果补包赶得上，我们想沿用今晚 22:00 的发布窗口，但会上还没有值班排班信息。" },
    { time: "21:41", speaker: "主持人", text: "先把已核实的结论写回清单。候选包和发布窗口都确认后，再决定是否上线。" }
  ];
  const topics = {
    test: {
      title: "关键回归",
      matches: /回归.*(?:报告|依据)/,
      reason: "团队清单写着回归通过，缺少可追溯的测试报告。"
    },
    engineering: {
      title: "RC2 闪退修复",
      matches: /闪退.*RC2|RC2.*闪退/i,
      reason: "会上提到 RC2 可能在合入前构建，需要查构建记录。"
    },
    rollout: { title: "灰度上限" },
    release: {
      title: "发布窗口",
      matches: /22:00.*发布窗口|发布窗口.*22:00/,
      reason: "目前只有拟议时间，需要核实发布值班窗口。"
    }
  };
  const knownPeople = new Map(roster.map(person => [person.id, person]));
  const $ = (id) => document.getElementById("live" + id);
  const ui = {
    host: $("Host"), personal: $("Personal"), hostView: $("HostView"), personalView: $("PersonalView"),
    play: $("Play"), next: $("Next"), reset: $("Reset"), status: $("Status"), log: $("Log"),
    empty: $("Empty"), feed: $("Feed"), facts: $("Facts"), person: $("Person"),
    inbox: $("Inbox"), library: $("Library")
  };
  let session = newSession();
  let playback = null;
  let displayedInbox = [];

  function newSession() {
    const priorRelease = knownPeople.get("release").team;
    return {
      nextTurn: 0,
      requests: new Map(),
      personal: new Map(roster.map(person => [person.id, person.personal])),
      facts: {
        test: knownPeople.get("test").team,
        engineering: knownPeople.get("engineering").team,
        rollout: { key: "10%", text: "灰度上限为 10%。", source: priorRelease.source },
        release: { key: priorRelease.key, text: "发布时间待发布负责人确认。", source: priorRelease.source }
      }
    };
  }

  function log(speaker, text, kind = "") {
    const follow = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 36;
    const time = turns[session.nextTurn - 1]?.time;
    const entry = node("li", ("live-event " + kind).trim());
    const content = node("div");
    content.append(node("strong", "", speaker), node("p", "", text));
    entry.append(node("time", "event-time", time), content);
    ui.empty.hidden = true;
    ui.feed.append(entry);
    if (follow) ui.log.scrollTop = ui.log.scrollHeight;
  }

  function comparePersonalKnowledge(request, knowledge) {
    if (request.id === "release" && knowledge.key === "draft") {
      return {
        status: "pending",
        knowledge,
        text: "个人预案写的是 22:00，现有资料还不能确认值班窗口。已请陈雨核对。"
      };
    }
    const aligned = request.team.key === knowledge.key;
    return { status: aligned ? "aligned" : "delta", knowledge, text: knowledge.text };
  }

  function sendAnswer(request, reply) {
    request.reply = reply;
    if (reply.status === "aligned") {
      session.facts[request.id] = { ...request.team, source: reply.knowledge.source, updated: true };
    }
    const person = knownPeople.get(request.id);
    log(person.name + "的个人 Agent · 回传", reply.text + " 依据 · " + reply.knowledge.source,
      reply.status === "delta" ? "conflict" : "answer");
    if (reply.status === "aligned") {
      log("会议 Agent · 补充依据", "关键回归结论一致，已将测试报告写入团队知识库。", "agent");
    } else if (reply.status === "delta") {
      log("会议 Agent · 标记冲突", "个人 Agent 回传的构建依据和团队清单有出入，暂保留两份记录供会议方处理。", "conflict");
    }
    refresh();
  }

  function askPersonalAgent(person, turn) {
    const { id, name } = person;
    const team = session.facts[id];
    const reportedConflict = id === "engineering" && team.key === "rc2" &&
      /RC2[^。？！]{0,20}(?:合入前|早于合入)/i.test(turn.text);
    const request = {
      id,
      question: id === "release" ? "今晚 22:00 的发布窗口可用吗？" : person.question,
      turn,
      team,
      reportedConflict,
      rollout: id === "release" ? session.facts.rollout.text : ""
    };
    session.requests.set(id, request);
    if (reportedConflict) {
      log("会议 Agent · 发现冲突", "会上提到 RC2 可能早于合入，和团队清单的「修复已进入 RC2」有出入。", "conflict");
    }
    log("会议 Agent · 主动询问", topics[id].reason + " 已问" + name + "的个人 Agent「" + request.question + "」", "agent");

    const meeting = session;
    setTimeout(() => {
      if (session === meeting) sendAnswer(request, comparePersonalKnowledge(request, meeting.personal.get(id)));
    }, 1050);
  }

  function processUtterance(turn) {
    const limit = turn.speaker === "主持人" && turn.text.match(/灰度上限确定为\s*(\d+)%/);
    if (limit) {
      const previous = session.facts.rollout;
      const value = limit[1] + "%";
      session.facts.rollout = {
        key: value, text: "灰度上限为 " + value + "。",
        source: turn.time + " · 主持人会上确认", updated: true
      };
      log("会议 Agent · 更新知识库", "已记录新的灰度上限，" + previous.key + " → " + value + "。", "agent");
    }
    for (const person of roster) {
      if (!session.requests.has(person.id) && topics[person.id].matches.test(turn.text)) {
        askPersonalAgent(person, turn);
      }
    }
  }

  function nextTurn() {
    if (session.nextTurn === turns.length) return;
    const turn = turns[session.nextTurn++];
    log(turn.speaker, turn.text);
    processUtterance(turn);
    if (session.nextTurn === turns.length) stopPlayback();
    refresh();
  }

  function stopPlayback() {
    clearInterval(playback);
    playback = null;
  }

  function adoptAnswer(request) {
    const evidence = request.reply.knowledge;
    session.facts[request.id] = { ...evidence, source: "会议方采纳 · " + evidence.source, updated: true };
    log("会议 Agent · 写回团队知识库", topics[request.id].title + "已更新。" + evidence.text, "agent");
    refresh();
    document.getElementById("liveFact-" + request.id)?.focus({ preventScroll: true });
  }

  function replyAsOwner(request, available) {
    if (request.reply?.status !== "pending") return;
    const text = available ? "今晚 22:00 的发布窗口可用。" : "今晚 22:00 的发布窗口不可用，需要改期。";
    const knowledge = { key: available ? "available" : "unavailable", text, source: "陈雨本人答复 · 本次演示" };
    session.personal.set(request.id, knowledge);
    sendAnswer(request, { status: "confirmed", knowledge, text });
    ui.person.focus({ preventScroll: true });
  }

  function evidenceCard(title, knowledge, kind = "live-note") {
    const card = node("div", kind);
    card.append(node("h4", "", title), node("p", "", knowledge.text));
    if (knowledge.source) card.append(node("small", "live-source", knowledge.source));
    return card;
  }

  function factStatus(fact, request) {
    if (fact.updated) return ["已更新", ""];
    if (!request) return [];
    const statuses = {
      delta: ["有冲突", "delta"],
      pending: ["需本人确认", "pending"],
      confirmed: ["待会议方采纳", "verified"]
    };
    if (request.reply) return statuses[request.reply.status] ?? [];
    return request.reportedConflict ? ["冲突待核实", "delta"] : ["查证中", "unknown"];
  }

  function renderFacts() {
    ui.facts.replaceChildren(...Object.entries(session.facts).map(([id, fact]) => {
      const request = session.requests.get(id);
      const reply = request?.reply;
      const [label, kind] = factStatus(fact, request);
      const card = node("article", "live-fact");
      card.id = "liveFact-" + id;
      card.tabIndex = -1;
      const header = node("div", "panel-head");
      header.append(node("h4", "", topics[id].title));
      if (label) header.append(node("span", ("tag " + kind).trim(), label));
      card.append(header, node("p", "", fact.text), node("small", "live-source", fact.source));

      if (request?.reportedConflict && !reply) {
        card.append(evidenceCard("会上提出的疑点", { text: request.turn.text }, "claim conflict"));
      }
      if (!fact.updated && ["delta", "confirmed"].includes(reply?.status)) {
        const conflict = reply.status === "delta";
        card.append(evidenceCard(conflict ? "个人 Agent 的构建依据" : "本人已确认",
          reply.knowledge, conflict ? "claim conflict" : "claim personal-claim"));
        const adopt = button(conflict ? "采纳构建依据" : "采纳本人答复");
        adopt.addEventListener("click", () => adoptAnswer(request));
        const controls = node("div", "controls");
        controls.append(adopt);
        card.append(controls);
      }
      return card;
    }));
  }

  function renderInbox() {
    const id = ui.person.value;
    const knowledge = session.personal.get(id);
    const request = session.requests.get(id);
    const reply = request?.reply;
    const version = [id, knowledge, request, reply];
    if (version.every((value, index) => value === displayedInbox[index])) return;
    displayedInbox = version;
    ui.library.replaceChildren(evidenceCard(topics[id].title, knowledge));
    if (!request) {
      ui.inbox.replaceChildren(node("p", "empty", "暂无来自这场会议的询问。"));
      return;
    }
    const details = node("details");
    details.append(node("summary", "", "查看转来的发言与团队口径"),
      node("p", "", request.turn.time + " · " + request.turn.speaker + " · " + request.turn.text),
      node("p", "", request.team.text + (request.rollout ? " " + request.rollout : "")));
    const incoming = evidenceCard("发版会 · 会议 Agent", { text: request.question });
    incoming.append(details);
    ui.inbox.replaceChildren(incoming);
    if (!reply) {
      ui.inbox.append(node("p", "input-hint", "个人 Agent 正在核对自己的项目资料。"));
      return;
    }
    ui.inbox.append(evidenceCard("个人 Agent · 已回传会议", { text: reply.text, source: reply.knowledge.source }));
    if (reply.status === "pending") {
      const owner = evidenceCard("需要本人确认", { text: request.question });
      const controls = node("div", "controls");
      const available = button("22:00 可用", "primary");
      const unavailable = button("窗口不可用");
      available.addEventListener("click", () => replyAsOwner(request, true));
      unavailable.addEventListener("click", () => replyAsOwner(request, false));
      controls.append(available, unavailable);
      owner.append(controls);
      ui.inbox.append(owner);
    }
  }

  function refresh() {
    const ended = session.nextTurn === turns.length;
    const phase = ended ? "发言结束" : playback ? "播放中" : session.nextTurn ? "已暂停" : "待开始";
    ui.status.textContent = phase + " · 已收到 " + session.nextTurn + "/" + turns.length + " 条发言";
    ui.play.textContent = playback ? "暂停播放" : session.nextTurn && !ended ? "继续播放" : "播放会议";
    ui.play.disabled = ended;
    ui.next.disabled = ended || playback !== null;
    ui.reset.disabled = session.nextTurn === 0;
    renderFacts();
    renderInbox();
  }

  function setPerspective(isHost) {
    ui.host.hidden = !isHost;
    ui.personal.hidden = isHost;
    ui.hostView.setAttribute("aria-pressed", String(isHost));
    ui.personalView.setAttribute("aria-pressed", String(!isHost));
  }

  for (const person of roster) {
    const option = node("option", "", person.name + " · " + person.role);
    option.value = person.id;
    ui.person.add(option);
  }
  ui.person.value = "engineering";
  ui.person.addEventListener("change", renderInbox);
  ui.hostView.addEventListener("click", () => setPerspective(true));
  ui.personalView.addEventListener("click", () => setPerspective(false));
  ui.next.addEventListener("click", nextTurn);
  ui.play.addEventListener("click", () => {
    if (playback) {
      stopPlayback();
      refresh();
      return;
    }
    playback = setInterval(nextTurn, 3800);
    nextTurn();
  });
  ui.reset.addEventListener("click", () => {
    stopPlayback();
    session = newSession();
    ui.feed.replaceChildren();
    ui.empty.hidden = false;
    refresh();
  });
  refresh();
})(roles);
