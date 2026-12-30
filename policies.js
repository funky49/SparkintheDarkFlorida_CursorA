const POLICY_PATHS = [
  "policies/ai.txt",
  "policies/gambling.txt",
  "policies/privacy.txt",
  "policies/student-data-privacy.txt",
  "policies/terms-of-service.txt",
];

const FRAME_WIDTH = 109;
const TEXT_LEFT = 8;
const TEXT_RIGHT = 103;
const TEXT_WIDTH = TEXT_RIGHT - TEXT_LEFT;

const TITLES = {
  "ai.txt": "AI",
  "gambling.txt": "Gambling",
  "privacy.txt": "Privacy",
  "student-data-privacy.txt": "Student Data Privacy",
  "terms-of-service.txt": "Terms of Service",
};

function titleFor(path) {
  const name = path.split("/").pop();
  if (TITLES[name]) return TITLES[name];
  return name
    .replace(/\.txt$/i, "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function interiorSpan(line) {
  let bestStart = 0;
  let bestEnd = 0;
  let bestLen = 0;
  let i = 0;
  while (i < line.length) {
    if (line[i] === " ") {
      let j = i;
      while (j < line.length && line[j] === " ") j += 1;
      if (j - i > bestLen) {
        bestStart = i;
        bestEnd = j;
        bestLen = j - i;
      }
      i = j;
    } else {
      i += 1;
    }
  }
  return { start: bestStart, end: bestEnd, width: bestLen };
}

function isTitleSlot(line) {
  return line.includes("[[") && line.includes("]]");
}

function isBodyLine(line) {
  return !isTitleSlot(line) && interiorSpan(line).width >= 90;
}

function isStraightWall(line) {
  return (
    line.startsWith("$$") &&
    line.endsWith("$$") &&
    line.length === FRAME_WIDTH &&
    /^ +$/.test(line.slice(2, -2))
  );
}

function centerIn(text, width) {
  const clipped =
    text.length > width ? text.slice(0, Math.max(0, width - 3)) + "..." : text;
  const pad = width - clipped.length;
  const left = Math.floor(pad / 2);
  return " ".repeat(left) + clipped + " ".repeat(pad - left);
}

function fillSlot(line, text) {
  const start = line.indexOf("[[") + 2;
  const end = line.indexOf("]]");
  if (start < 2 || end < start) return line;
  return line.slice(0, start) + centerIn(text, end - start) + line.slice(end);
}

function placeText(line, text) {
  const clipped = text.slice(0, TEXT_WIDTH);
  const padded = clipped + " ".repeat(TEXT_WIDTH - clipped.length);
  return line.slice(0, TEXT_LEFT) + padded + line.slice(TEXT_RIGHT);
}

function asciiSafe(text) {
  return text
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u00a7/g, "Sec. ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

function wrapPolicy(text, width) {
  const normalized = asciiSafe(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\t/g, "    ");
  const lines = [];

  for (const raw of normalized.split("\n")) {
    if (raw.trim() === "") {
      lines.push("");
      continue;
    }

    const indent = raw.match(/^ */)[0].slice(0, Math.min(8, width - 1));
    const words = raw.trim().split(/\s+/);
    let current = indent;

    for (let word of words) {
      const room = width - indent.length;
      while (word.length > room) {
        if (current !== indent) {
          lines.push(current);
          current = indent;
        }
        lines.push(indent + word.slice(0, room));
        word = word.slice(room);
      }

      const candidate = current === indent ? indent + word : current + " " + word;
      if (candidate.length <= width) {
        current = candidate;
      } else {
        lines.push(current);
        current = indent + word;
      }
    }

    if (current !== indent || words.length === 0) lines.push(current);
  }

  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function renderFrame(templateText, title, filename, bodyText) {
  const source = templateText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  if (source.length && source[source.length - 1] === "") source.pop();

  const lines = source.map((line) => {
    if (line.length === FRAME_WIDTH) return line;
    if (line.length > FRAME_WIDTH) return line.slice(0, FRAME_WIDTH);
    return line + " ".repeat(FRAME_WIDTH - line.length);
  });

  const slotIndexes = [];
  lines.forEach((line, index) => {
    if (isTitleSlot(line)) slotIndexes.push(index);
  });

  if (slotIndexes[0] !== undefined) lines[slotIndexes[0]] = fillSlot(lines[slotIndexes[0]], title);
  if (slotIndexes[1] !== undefined) lines[slotIndexes[1]] = fillSlot(lines[slotIndexes[1]], filename);
  if (slotIndexes[2] !== undefined) lines[slotIndexes[2]] = fillSlot(lines[slotIndexes[2]], "policies");

  let bodyIndexes = [];
  lines.forEach((line, index) => {
    if (isBodyLine(line)) bodyIndexes.push(index);
  });

  const wrapped = wrapPolicy(bodyText, TEXT_WIDTH);
  if (wrapped.length === 0) wrapped.push("This policy file is empty.");

  if (wrapped.length > bodyIndexes.length) {
    const extra = wrapped.length - bodyIndexes.length;
    const straight = bodyIndexes.filter((index) => isStraightWall(lines[index]));
    const insertAfter = straight.length ? straight[straight.length - 1] : bodyIndexes[bodyIndexes.length - 1];
    const repeat = lines[insertAfter];
    lines.splice(insertAfter + 1, 0, ...Array(extra).fill(repeat));
    bodyIndexes = [];
    lines.forEach((line, index) => {
      if (isBodyLine(line)) bodyIndexes.push(index);
    });
  }

  wrapped.forEach((text, index) => {
    if (index < bodyIndexes.length) {
      lines[bodyIndexes[index]] = placeText(lines[bodyIndexes[index]], text);
    }
  });

  return lines.join("\n");
}

async function readText(path) {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error("Could not read " + path + " (" + response.status + ")");
  }
  return response.text();
}

function embeddedText(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing " + id);
  return node.textContent.replace(/^\n/, "");
}

function policySection(path, frame, plain, error) {
  const title = titleFor(path);
  const id = path.split("/").pop().replace(/\.txt$/i, "");
  const section = document.createElement("section");
  section.className = "policy";
  section.id = id;

  const heading = document.createElement("h2");
  heading.textContent = title;
  section.appendChild(heading);

  if (error) {
    const alert = document.createElement("p");
    alert.className = "error";
    alert.textContent = error;
    section.appendChild(alert);
  }

  const pre = document.createElement("pre");
  pre.className = "frame";
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", title + " policy, shown in an ASCII frame");
  pre.textContent = frame;
  section.appendChild(pre);

  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Read as plain text";
  const plainPre = document.createElement("pre");
  plainPre.className = "plain";
  plainPre.textContent = plain;
  details.appendChild(summary);
  details.appendChild(plainPre);
  section.appendChild(details);

  return section;
}

async function loadPolicies() {
  const status = document.getElementById("status");
  const list = document.getElementById("policies");
  const nav = document.getElementById("policy-nav");

  POLICY_PATHS.forEach((path) => {
    const link = document.createElement("a");
    link.href = "#" + path.split("/").pop().replace(/\.txt$/i, "");
    link.textContent = titleFor(path);
    nav.appendChild(link);
  });

  let templateText;
  try {
    templateText = embeddedText("ascii-template");
  } catch (error) {
    status.textContent = "The ASCII template is missing from this page.";
    status.classList.add("error");
    return;
  }

  status.textContent = "Loading policies…";

  for (const path of POLICY_PATHS) {
    const title = titleFor(path);
    const filename = path.split("/").pop();
    try {
      const body = await readText(path);
      const frame = renderFrame(templateText, title, filename, body);
      list.appendChild(policySection(path, frame, body.replace(/\r\n/g, "\n"), ""));
    } catch (error) {
      const message = title + " could not be loaded from " + path + ".";
      const frame = renderFrame(templateText, title, filename, message);
      list.appendChild(policySection(path, frame, message, message));
    }
  }

  status.textContent = "";
}

if (typeof document !== "undefined") {
  loadPolicies();
}
