const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#primary-nav");
const languageButton = document.querySelector(".language-toggle");
const description = document.querySelector('meta[name="description"]');
const sheetUrl = "https://docs.google.com/spreadsheets/d/e/2PACX-1vSHy-vsen27jIVpJuYb82VYUMVayNU5cp3gC_CO9hfrMOx1IE9QncGtGgMFYbZNKE4i1TS-ivFOwqWE/pub?gid=0&single=true&output=csv";
const sheetStatus = document.querySelector("#sheet-status");
const sheetDetails = document.querySelector("#sheet-details");
const sheetRetry = document.querySelector("#sheet-retry");
const lineLink = document.querySelector("#line-link");
const lineLinkStatus = document.querySelector("#line-link-status");
const parallaxLayers = document.querySelectorAll("[data-parallax-speed]");
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
let currentLanguage = "th";
let sheetState = "loading";
let sheetData = null;
let sheetError = "network";
let parallaxFrame = 0;

class SheetFormatError extends Error {}

const updateParallax = () => {
  parallaxFrame = 0;
  const offsets = Array.from(parallaxLayers, (layer) => {
    const section = layer.closest("section");
    const bounds = section.getBoundingClientRect();
    const progress = section.id === "top" ? -bounds.top : window.innerHeight - bounds.top;
    const distance = Math.min(Math.max(progress, 0), window.innerHeight + bounds.height);
    const offset = distance * Number(layer.dataset.parallaxSpeed);
    return Math.max(-180, Math.min(offset, 180));
  });
  parallaxLayers.forEach((layer, index) => {
    layer.style.setProperty("--parallax-offset", `${offsets[index]}px`);
  });
};

const scheduleParallax = () => {
  if (!motionPreference.matches && !parallaxFrame) {
    parallaxFrame = window.requestAnimationFrame(updateParallax);
  }
};

motionPreference.addEventListener("change", () => {
  if (motionPreference.matches) {
    window.cancelAnimationFrame(parallaxFrame);
    parallaxFrame = 0;
    parallaxLayers.forEach((layer) => layer.style.removeProperty("--parallax-offset"));
  } else {
    scheduleParallax();
  }
});
window.addEventListener("scroll", scheduleParallax, { passive: true });
window.addEventListener("resize", scheduleParallax);
scheduleParallax();

const formatBirthDate = (value, language) => {
  if (!value) return value;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new SheetFormatError("Date of birth must use YYYY-MM-DD");
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new SheetFormatError("Date of birth is not a valid date");
  }
  return new Intl.DateTimeFormat(language === "th" ? "th-TH" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(date);
};

const formatPhone = (value) => {
  if (!/^[\d+().\s-]+$/.test(value)) return null;
  let number = value.replace(/[().\s-]/g, "");
  if (!/^\+?\d{7,15}$/.test(number)) return null;
  if (/^\+660[689]\d{8}$/.test(number)) number = `+66${number.slice(4)}`;
  if (number.startsWith("+66") && !/^\+66[1-9]\d{7,8}$/.test(number)) return null;
  const internationalMobile = /^\+66([689]\d{8})$/.exec(number);
  const localMobile = /^(0[689]\d{8})$/.exec(number);
  if (internationalMobile) {
    const mobile = internationalMobile[1];
    return { number, display: `+66 ${mobile.slice(0, 2)} ${mobile.slice(2, 5)} ${mobile.slice(5)}` };
  }
  if (localMobile) {
    const mobile = localMobile[1];
    return { number, display: `${mobile.slice(0, 3)} ${mobile.slice(3, 6)} ${mobile.slice(6)}` };
  }
  return { number, display: value };
};

const isLineUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "line.me" || url.hostname === "lin.ee")
      && !url.username && !url.password && !url.port;
  } catch (error) {
    if (error instanceof TypeError) return false;
    throw error;
  }
};

const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += char;
      }
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(field);
      field = "";
      closedQuote = false;
      if (char !== ',') {
        rows.push(row);
        row = [];
        if (char === '\r' && input[index + 1] === '\n') index += 1;
      }
    } else if (char === '"' && field === "" && !closedQuote) {
      quoted = true;
    } else if (char === '"' || closedQuote) {
      throw new SheetFormatError("Invalid CSV quoting");
    } else {
      field += char;
    }
  }
  if (quoted) throw new SheetFormatError("Unterminated quoted CSV field");
  if (row.length || field || closedQuote) {
    row.push(field);
    rows.push(row);
  }

  const header = rows.shift();
  if (!header || header.length !== 3 || header.join(",") !== "key,value_th,value_en") {
    throw new SheetFormatError("CSV must have key,value_th,value_en headers");
  }
  const values = new Map();
  for (const cells of rows) {
    if (cells.length === 1 && cells[0].trim() === "") continue;
    if (cells.length !== 3 || !cells[0].trim() || values.has(cells[0].trim())) {
      throw new SheetFormatError("CSV contains an invalid or duplicate key");
    }
    const key = cells[0].trim();
    const th = cells[1].trim();
    const en = cells[2].trim();
    values.set(key, key === "date_of_birth"
      ? { th: formatBirthDate(th, "th"), en: formatBirthDate(en, "en") }
      : { th, en });
  }
  return values;
};

const renderSheet = () => {
  const statusText = {
    loading: { th: "กำลังโหลดข้อมูลฉุกเฉิน…", en: "Loading emergency information…" },
    error: sheetError === "format"
      ? { th: "รูปแบบ Google Sheet หรือวันเกิดไม่ถูกต้อง หรือมี key ซ้ำ โปรดตรวจสอบชีตและลองอีกครั้ง", en: "The Google Sheet or date of birth has an invalid format, or there are duplicate keys. Check the sheet and try again." }
      : { th: "ไม่สามารถโหลดข้อมูลฉุกเฉินได้ โปรดตรวจสอบการเชื่อมต่อและลองอีกครั้ง", en: "Unable to load emergency information. Check your connection and try again." },
    loaded: { th: "", en: "" }
  };
  sheetStatus.textContent = statusText[sheetState][currentLanguage];
  sheetDetails.hidden = sheetState !== "loaded";
  sheetRetry.hidden = sheetState !== "error";
  document.querySelectorAll("[data-sheet-key]").forEach((element) => {
    const value = sheetData?.get(element.dataset.sheetKey)?.[currentLanguage];
    const unavailable = sheetState === "loading"
      ? (currentLanguage === "th" ? "กำลังโหลด…" : "Loading…")
      : sheetState === "error"
        ? (currentLanguage === "th" ? "โหลดข้อมูลไม่ได้" : "Unable to load")
        : (currentLanguage === "th" ? "ไม่ได้ระบุ" : "Not provided");
    element.textContent = value || unavailable;
    if (element.classList.contains("emergency-phone")) {
      element.removeAttribute("href");
      element.removeAttribute("aria-label");
      if (value) {
        const phone = formatPhone(value);
        if (phone) {
          element.textContent = phone.display;
          element.href = `tel:${phone.number}`;
          element.setAttribute("aria-label", `${currentLanguage === "th" ? "โทร" : "Call"} ${phone.display}`);
        } else {
          element.textContent = `${value} (${currentLanguage === "th" ? "เบอร์โทรไม่ถูกต้อง" : "Invalid phone number"})`;
        }
      }
    }
  });
  const lineUrl = sheetState === "loaded" ? sheetData?.get("line_url")?.[currentLanguage] : "";
  const validLineUrl = lineUrl && isLineUrl(lineUrl);
  lineLink.removeAttribute("href");
  if (validLineUrl) lineLink.href = lineUrl;
  lineLinkStatus.hidden = !lineUrl || validLineUrl;
  lineLinkStatus.textContent = lineLinkStatus.hidden ? "" : (currentLanguage === "th"
    ? "ลิงก์ LINE ไม่ถูกต้อง โปรดตรวจสอบข้อมูลในชีต"
    : "The LINE link is invalid. Check the sheet.");
};

const loadSheet = async () => {
  sheetState = "loading";
  renderSheet();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const requestUrl = new URL(sheetUrl);
    requestUrl.searchParams.set("_", Date.now().toString());
    const response = await fetch(requestUrl, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error(`Sheet request failed: HTTP ${response.status}`);
    const data = parseCsv(await response.text());
    if (!data.size) throw new SheetFormatError("Sheet contains no data");
    sheetData = data;
    sheetState = "loaded";
  } catch (error) {
    console.error("Could not load emergency information:", error);
    sheetData = null;
    sheetError = error instanceof SheetFormatError ? "format" : "network";
    sheetState = "error";
  } finally {
    clearTimeout(timeout);
  }
  renderSheet();
};

sheetRetry.addEventListener("click", loadSheet);

const setLanguage = (language) => {
  currentLanguage = language;
  document.documentElement.lang = language;
  document.title = language === "en" ? "Personal Profile | Pink Elegant" : "ประวัติส่วนตัว | Personal Profile";
  description.content = language === "en" ? description.dataset.descriptionEn : description.dataset.descriptionTh;

  document.querySelectorAll("[data-en]").forEach((element) => {
    if (!element.dataset.th) element.dataset.th = element.textContent;
    element.textContent = language === "en" ? element.dataset.en : element.dataset.th;
  });

  document.querySelectorAll("[data-en-aria]").forEach((element) => {
    if (!element.dataset.thAria) element.dataset.thAria = element.getAttribute("aria-label");
    element.setAttribute("aria-label", language === "en" ? element.dataset.enAria : element.dataset.thAria);
  });

  languageButton.textContent = language === "en" ? "TH" : "EN";
  languageButton.setAttribute("aria-pressed", String(language === "en"));
  languageButton.setAttribute("aria-label", language === "en" ? "เปลี่ยนภาษาเป็นภาษาไทย" : "Switch language to English");
  const menuIsOpen = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-label", language === "en"
    ? (menuIsOpen ? "Close navigation menu" : "Open navigation menu")
    : (menuIsOpen ? "ปิดเมนูนำทาง" : "เปิดเมนูนำทาง"));
  renderSheet();
};

languageButton.addEventListener("click", () => {
  setLanguage(currentLanguage === "th" ? "en" : "th");
});

menuButton.addEventListener("click", () => {
  const isOpen = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isOpen));
  menuButton.setAttribute("aria-label", currentLanguage === "en"
    ? (isOpen ? "Open navigation menu" : "Close navigation menu")
    : (isOpen ? "เปิดเมนูนำทาง" : "ปิดเมนูนำทาง"));
  navigation.dataset.open = String(!isOpen);
});

navigation.addEventListener("click", (event) => {
  if (event.target instanceof HTMLAnchorElement && window.matchMedia("(max-width: 700px)").matches) {
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", currentLanguage === "en" ? "Open navigation menu" : "เปิดเมนูนำทาง");
    delete navigation.dataset.open;
  }
});

document.querySelector("#current-year").textContent = String(new Date().getFullYear());
setLanguage("th");
loadSheet();
