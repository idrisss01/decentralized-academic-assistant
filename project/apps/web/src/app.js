import {
  createWalletClient,
  custom,
  getAddress,
  parseAbi,
} from "viem";

const API_BASE =
  window.__API_BASE_URL__ ||
  localStorage.getItem("apiBaseUrl") ||
  "http://localhost:3001/api";

const contractConfig = {
  chainId: Number(import.meta.env.VITE_CHAIN_ID || 31337),
  roleManager: import.meta.env.VITE_ROLE_MANAGER_ADDRESS || "",
  announcementLog: import.meta.env.VITE_ANNOUNCEMENT_LOG_ADDRESS || "",
  documentRegistry: import.meta.env.VITE_DOCUMENT_REGISTRY_ADDRESS || "",
  acknowledgmentLog: import.meta.env.VITE_ACKNOWLEDGMENT_LOG_ADDRESS || "",
};

const state = {
  token: localStorage.getItem("daaToken"),
  principal: null,
  view: "student",
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const elements = {
  walletPill: $("#walletPill"),
  chainStatus: $("#chainStatus"),
  chainDetail: $("#chainDetail"),
  chatLog: $("#chatLog"),
  announcementList: $("#announcementList"),
  adminSummary: $("#adminSummary"),
  verifyResult: $("#verifyResult"),
};

const hasContractConfig = (kind) => {
  if (kind === "announcement") return Boolean(contractConfig.announcementLog);
  if (kind === "document") return Boolean(contractConfig.documentRegistry);
  if (kind === "acknowledgment") return Boolean(contractConfig.acknowledgmentLog);
  if (kind === "group") return Boolean(contractConfig.roleManager);
  return false;
};

const shouldUseContractWrite = (kind) =>
  Boolean(window.ethereum && state.principal && hasContractConfig(kind));

const isNumericId = (value) => /^[1-9]\d*$/.test(String(value));

const api = async (path, options = {}) => {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    const message =
      data.error?.message || `Request failed with ${response.status}`;
    throw new Error(message);
  }

  return data;
};

const toast = (message, variant = "info") => {
  const node = document.createElement("div");
  node.className = `toast ${variant}`;
  node.textContent = message;
  $("#toastRegion").append(node);
  setTimeout(() => node.remove(), 4200);
};

const shortAddress = (address) =>
  address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "Disconnected";

const updateSession = () => {
  elements.walletPill.textContent = state.principal?.walletAddress
    ? `${shortAddress(state.principal.walletAddress)} · ${state.principal.groups.map((group) => group.id).join(", ")}`
    : "Disconnected";
};

const loadHealth = async () => {
  try {
    const health = await api("/health");
    elements.chainStatus.textContent =
      health.status === "ok" ? "API online" : "API degraded";
    elements.chainDetail.textContent = health.blockchain.abiWired
      ? "Contracts wired"
      : "Demo gateway active";
  } catch (error) {
    elements.chainStatus.textContent = "API offline";
    elements.chainDetail.textContent = error.message;
  }
};

const loadMe = async () => {
  if (!state.token) {
    updateSession();
    return;
  }

  try {
    const { principal } = await api("/auth/me");
    state.principal = principal;
  } catch {
    localStorage.removeItem("daaToken");
    state.token = null;
    state.principal = null;
  }

  updateSession();
};

const demoSession = async () => {
  const walletAddress = "0x0000000000000000000000000000000000000001";
  const { session } = await api("/auth/dev-session", {
    method: "POST",
    body: JSON.stringify({ walletAddress }),
  });
  state.token = session.accessToken;
  state.principal = session.principal;
  localStorage.setItem("daaToken", state.token);
  updateSession();
  await Promise.all([loadAnnouncements(), loadAdmin()]);
  toast("Demo session ready");
};

const connectWallet = async () => {
  if (!window.ethereum) {
    await demoSession();
    return;
  }

  const [walletAddress] = await window.ethereum.request({
    method: "eth_requestAccounts",
  });
  const { challenge } = await api("/auth/nonce", {
    method: "POST",
    body: JSON.stringify({ walletAddress }),
  });
  const signature = await window.ethereum.request({
    method: "personal_sign",
    params: [challenge.message, walletAddress],
  });
  const { session } = await api("/auth/verify", {
    method: "POST",
    body: JSON.stringify({ walletAddress, nonce: challenge.nonce, signature }),
  });
  state.token = session.accessToken;
  state.principal = session.principal;
  localStorage.setItem("daaToken", state.token);
  updateSession();
  await Promise.all([loadAnnouncements(), loadAdmin()]);
};

const requireSession = () => {
  if (!state.token) {
    throw new Error("Connect a wallet or start a demo session first.");
  }
};

const walletClient = async () => {
  if (!window.ethereum) {
    throw new Error("A browser wallet is required for contract mode.");
  }

  const [account] = await window.ethereum.request({
    method: "eth_requestAccounts",
  });
  return {
    account: getAddress(account),
    client: createWalletClient({
      account: getAddress(account),
      chain: {
        id: contractConfig.chainId,
        name: `configured-${contractConfig.chainId}`,
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: ["http://localhost:8545"] } },
      },
      transport: custom(window.ethereum),
    }),
  };
};

const publishAnnouncementOnChain = async ({ title, body, category, groupIds }) => {
  const { client, account } = await walletClient();
  return client.writeContract({
    account,
    address: contractConfig.announcementLog,
    abi: announcementLogAbi,
    functionName: "publish",
    args: [
      checksumToBytes32(await sha256Text(`${title}\n${body}`)),
      textToBytes32(category || "general"),
      textToBytes32(groupIds[0] || ""),
      "",
    ],
  });
};

const registerDocumentOnChain = async ({ title, checksum, groupIds, description }) => {
  const { client, account } = await walletClient();
  return client.writeContract({
    account,
    address: contractConfig.documentRegistry,
    abi: documentRegistryAbi,
    functionName: "register",
    args: [
      checksumToBytes32(checksum),
      title,
      textToBytes32(groupIds[0] || ""),
      description || "",
    ],
  });
};

const acknowledgeOnChain = async (id) => {
  const { client, account } = await walletClient();
  return client.writeContract({
    account,
    address: contractConfig.acknowledgmentLog,
    abi: acknowledgmentLogAbi,
    functionName: "acknowledge",
    args: [BigInt(id)],
  });
};

const assignGroupOnChain = async ({ walletAddress, groupId }) => {
  const { client, account } = await walletClient();
  return client.writeContract({
    account,
    address: contractConfig.roleManager,
    abi: roleManagerAbi,
    functionName: "assignGroup",
    args: [getAddress(walletAddress), textToBytes32(groupId)],
  });
};

const loadAnnouncements = async () => {
  if (!state.token) {
    elements.announcementList.innerHTML = `<div class="record-row"><p>Connect to load group-filtered announcements.</p></div>`;
    return;
  }

  const { announcements } = await api("/announcements");
  elements.announcementList.innerHTML =
    announcements
      .map(
        (item) => `
          <article class="record-row">
            <header>
              <div>
                <strong>${escapeHtml(item.title)}</strong>
                <small>${escapeHtml(item.groupIds.length ? item.groupIds.join(", ") : "All groups")}</small>
              </div>
              <button class="secondary ack-button" data-id="${item.id}" type="button">Read</button>
            </header>
            <p>${escapeHtml(item.body)}</p>
            <small>${escapeHtml(item.contractReference || "No chain reference")}</small>
          </article>
        `,
      )
      .join("") ||
    `<div class="record-row"><p>No announcements for your group yet.</p></div>`;
};

const acknowledge = async (id) => {
  const chainTxHash = shouldUseContractWrite("acknowledgment") && isNumericId(id)
    ? await acknowledgeOnChain(id)
    : undefined;
  const { acknowledgment } = await api(`/acknowledgments/${id}`, {
    method: "POST",
    body: JSON.stringify({ chainTxHash }),
  });
  toast(
    `Acknowledged at ${new Date(acknowledgment.acknowledgedAt).toLocaleString()}`,
  );
};

const sendChat = async (message) => {
  elements.chatLog.insertAdjacentHTML(
    "beforeend",
    `<div class="message user"><small>You</small><p>${escapeHtml(message)}</p></div>`,
  );
  const result = await api("/chat", {
    method: "POST",
    body: JSON.stringify({ message }),
  });
  elements.chatLog.insertAdjacentHTML(
    "beforeend",
    `<div class="message"><small>Assistant · ${escapeHtml(result.permission.groups.join(", "))}</small><p>${escapeHtml(
      result.answer,
    )}</p></div>`,
  );
  elements.chatLog.scrollTop = elements.chatLog.scrollHeight;
};

const publishAnnouncement = async (form) => {
  requireSession();
  const groupIds = parseGroupIds(form.groupIds.value);
  const title = form.title.value;
  const category = form.category.value;
  const body = form.body.value;
  const chainTxHash = shouldUseContractWrite("announcement")
    ? await publishAnnouncementOnChain({ title, category, body, groupIds })
    : undefined;
  await api("/announcements", {
    method: "POST",
    body: JSON.stringify({
      title,
      category,
      body,
      groupIds,
      chainTxHash,
    }),
  });
  form.reset();
  await loadAnnouncements();
  toast("Announcement published");
};

const registerDocument = async (form) => {
  requireSession();
  const file = form.file.files[0];
  const title = form.title.value;
  const description = form.description.value;
  const groupIds = parseGroupIds(form.groupIds.value);
  const checksum = file ? await sha256File(file) : await sha256Text(title);
  const chainTxHash = shouldUseContractWrite("document")
    ? await registerDocumentOnChain({ title, checksum, groupIds, description })
    : undefined;
  await api("/documents", {
    method: "POST",
    body: JSON.stringify({
      title,
      description,
      groupIds,
      checksum,
      mimeType: file?.type,
      chainTxHash,
    }),
  });
  form.reset();
  toast("Document hash registered");
};

const verifyDocument = async (form) => {
  requireSession();
  const file = $("#verifyFile").files[0];
  const checksum = file ? await sha256File(file) : undefined;
  const { verification } = await api("/documents/verify", {
    method: "POST",
    body: JSON.stringify({
      documentId: form.documentId.value || undefined,
      checksum,
    }),
  });
  elements.verifyResult.textContent = JSON.stringify(verification, null, 2);
};

const loadAdmin = async () => {
  if (!state.token) {
    elements.adminSummary.innerHTML = `<div class="metric"><span>Session</span><strong>Locked</strong></div>`;
    return;
  }

  const summary = await api("/admin/summary");
  elements.adminSummary.innerHTML = `
    <div class="metric"><span>Groups</span><strong>${summary.groups.length}</strong></div>
    <div class="metric"><span>Roles</span><strong>${summary.roles.length}</strong></div>
    <div class="metric"><span>RPC</span><strong>${summary.blockchain.rpcConfigured ? "On" : "Demo"}</strong></div>
    <div class="metric"><span>ABI</span><strong>${summary.blockchain.abiWired ? "Wired" : "Pending"}</strong></div>
  `;
};

const assignGroup = async (form) => {
  const walletAddress = form.walletAddress.value;
  const groupId = form.groupId.value;
  const chainTxHash = shouldUseContractWrite("group")
    ? await assignGroupOnChain({ walletAddress, groupId })
    : undefined;
  await api("/admin/groups/assign", {
    method: "POST",
    body: JSON.stringify({
      walletAddress,
      groupId,
      chainTxHash,
    }),
  });
  toast("Group assignment submitted");
};

const parseGroupIds = (value) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const sha256File = async (file) => {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return `sha256:${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

const sha256Text = async (value) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return `sha256:${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
};

const checksumToBytes32 = (value) => {
  const hex = value.replace(/^sha256:/, "").replace(/^0x/, "");
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) {
    throw new Error("Expected a SHA-256 checksum.");
  }
  return `0x${hex}`;
};

const textToBytes32 = (value = "") => {
  const clean = value.trim();
  if (!clean) {
    return "0x0000000000000000000000000000000000000000000000000000000000000000";
  }
  if (/^0x[a-fA-F0-9]{64}$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  if (bytes.length > 32) {
    throw new Error(`"${clean}" is too long for bytes32.`);
  }
  return `0x${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").padEnd(64, "0")}`;
};

const escapeHtml = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const switchView = (view) => {
  state.view = view;
  $$(".nav-item").forEach((button) =>
    button.classList.toggle("active", button.dataset.view === view),
  );
  $$(".view").forEach((node) =>
    node.classList.toggle("active", node.id === `${view}View`),
  );
  $("#viewTitle").textContent =
    `${view[0].toUpperCase()}${view.slice(1)} workspace`;
};

const bindEvents = () => {
  $$(".nav-item").forEach((button) =>
    button.addEventListener("click", () => switchView(button.dataset.view)),
  );
  $("#connectButton").addEventListener("click", () =>
    connectWallet().catch((error) => toast(error.message, "error")),
  );
  $("#demoButton").addEventListener("click", () =>
    demoSession().catch((error) => toast(error.message, "error")),
  );
  $("#refreshAnnouncements").addEventListener("click", () =>
    loadAnnouncements().catch((error) => toast(error.message, "error")),
  );
  $("#refreshAdmin").addEventListener("click", () =>
    loadAdmin().catch((error) => toast(error.message, "error")),
  );
  $("#announcementList").addEventListener("click", (event) => {
    const button = event.target.closest(".ack-button");
    if (button) {
      acknowledge(button.dataset.id).catch((error) =>
        toast(error.message, "error"),
      );
    }
  });
  $("#chatForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#chatInput");
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    sendChat(message).catch((error) => toast(error.message, "error"));
  });
  $("#announcementForm").addEventListener("submit", (event) => {
    event.preventDefault();
    publishAnnouncement(event.currentTarget).catch((error) =>
      toast(error.message, "error"),
    );
  });
  $("#documentForm").addEventListener("submit", (event) => {
    event.preventDefault();
    registerDocument(event.currentTarget).catch((error) =>
      toast(error.message, "error"),
    );
  });
  $("#verifyForm").addEventListener("submit", (event) => {
    event.preventDefault();
    verifyDocument(event.currentTarget).catch((error) =>
      toast(error.message, "error"),
    );
  });
  $("#groupForm").addEventListener("submit", (event) => {
    event.preventDefault();
    assignGroup(event.currentTarget).catch((error) =>
      toast(error.message, "error"),
    );
  });
};

const init = async () => {
  bindEvents();
  await loadHealth();
  await loadMe();
  await Promise.allSettled([loadAnnouncements(), loadAdmin()]);
};

init().catch((error) => toast(error.message, "error"));

const announcementLogAbi = parseAbi([
  "function publish(bytes32 contentHash, bytes32 category, bytes32 targetGroup, string metadataURI) returns (uint256)",
]);

const documentRegistryAbi = parseAbi([
  "function register(bytes32 fileHash, string fileName, bytes32 targetGroup, string metadataURI) returns (uint256)",
]);

const acknowledgmentLogAbi = parseAbi([
  "function acknowledge(uint256 announcementId)",
]);

const roleManagerAbi = parseAbi([
  "function assignGroup(address account, bytes32 group)",
]);
