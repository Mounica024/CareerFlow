import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ---------- PDF text extraction ----------

function extractTextOperators(content: string): string {
  const parts: string[] = [];
  const tjRe = /\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^\]\\]|\\.)*\]\s*TJ/g;
  let t: RegExpExecArray | null;
  while ((t = tjRe.exec(content)) !== null) {
    const op = t[0];
    const litRe = /\((?:\\.|[^\\()])*\)/g;
    let l: RegExpExecArray | null;
    let line = "";
    while ((l = litRe.exec(op)) !== null) {
      line += l[0].slice(1, -1).replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n");
    }
    parts.push(line);
  }
  return parts.join("\n");
}

async function inflateToText(data: Uint8Array, format: "deflate" | "deflate-raw"): Promise<string> {
  const ds = new DecompressionStream(format);
  const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  // Decode raw PDF bytes as latin1 so offsets align with the file structure
  let raw = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    raw += String.fromCharCode(...bytes.subarray(i, i + step));
  }

  // 1. Uncompressed text operators
  const directChunks: string[] = [];
  const textObjRe = /BT([\s\S]*?)ET/g;
  let m: RegExpExecArray | null;
  while ((m = textObjRe.exec(raw)) !== null) {
    const text = extractTextOperators(m[1]);
    if (text.trim()) directChunks.push(text);
  }

  if (directChunks.join("").replace(/\s/g, "").length >= 100) {
    return directChunks.join("\n");
  }

  // 2. Compressed streams: inflate FlateDecode streams and re-extract
  const streamRe = /stream\r?\n([\s\S]*?)endstream/g;
  let s: RegExpExecArray | null;
  while ((s = streamRe.exec(raw)) !== null) {
    try {
      const streamBytes = new Uint8Array(s[1].length);
      for (let i = 0; i < s[1].length; i++) streamBytes[i] = s[1].charCodeAt(i) & 0xff;
      const inflated = await inflateToText(streamBytes, "deflate");
      const text = extractTextOperators(inflated);
      if (text.trim()) directChunks.push(text);
    } catch {
      // skip streams that are not FlateDecode
    }
  }
  return directChunks.join("\n");
}

// ---------- DOCX text extraction ----------

async function extractDocxText(bytes: Uint8Array): Promise<string> {
  // DOCX is a zip archive; word/document.xml holds the main text.
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (dv.getUint32(offset, true) !== 0x04034b50) {
      const next = bytes.indexOf(0x50, offset + 1);
      if (next === -1 || next + 1 >= bytes.length || bytes[next + 1] !== 0x4b) break;
      offset = next;
      continue;
    }
    const method = dv.getUint16(offset + 8, true);
    const compressedSize = dv.getUint32(offset + 18, true);
    const nameLen = dv.getUint16(offset + 26, true);
    const extraLen = dv.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;

    if (name === "word/document.xml" && compressedSize > 0) {
      const data = bytes.subarray(dataStart, dataStart + compressedSize);
      let xml: string;
      if (method === 0) {
        xml = new TextDecoder().decode(data);
      } else {
        xml = await inflateToText(data, "deflate-raw");
      }
      return xml
        .replace(/<w:p[ >][^>]*>/g, "\n")
        .replace(/<w:tab[^>]*\/>/g, "\t")
        .replace(/<w:br[^>]*\/>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
    }
    offset = dataStart + compressedSize;
  }
  return "";
}

// ---------- Field extraction ----------

function cleanText(text: string): string {
  return text
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const KNOWN_SKILLS = [
  "javascript", "typescript", "python", "java", "c++", "c#", "go", "rust", "php",
  "ruby", "kotlin", "swift", "sql", "html", "css", "react", "angular", "vue",
  "next.js", "node.js", "nodejs", "express", "django", "flask", "spring boot",
  "laravel", "graphql", "rest api", "mongodb", "postgresql", "mysql", "redis",
  "elasticsearch", "aws", "azure", "gcp", "google cloud", "docker", "kubernetes",
  "terraform", "jenkins", "ci/cd", "git", "linux", "bash", "machine learning",
  "deep learning", "data science", "tensorflow", "pytorch", "pandas", "numpy",
  "scikit-learn", "tableau", "power bi", "spark", "hadoop", "kafka", "selenium",
  "cypress", "junit", "agile", "scrum", "gitlab", "flutter", "android", "ios",
  "tailwind", "redux", "microservices", "cybersecurity", "network security",
];

function extractSkills(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(lower)) {
      found.push(skill);
    }
  }
  return found;
}

function extractSection(text: string, headings: string[]): string[] {
  for (const heading of headings) {
    const re = new RegExp(
      `(?:^|\\n)\\s*${heading}\\s*:?\\s*\\n([\\s\\S]*?)(?=(?:\\n\\s*[A-Z][A-Za-z ]{2,30}\\s*:\\s*\\n)|$)`,
      "i"
    );
    const m = text.match(re);
    if (m && m[1]) {
      return m[1]
        .split("\n")
        .map((l) => l.replace(/^[\s\-•*\u2022\d.)]+/, "").trim())
        .filter((l) => l.length > 1 && l.length < 120)
        .slice(0, 30);
    }
  }
  return [];
}

function extractFields(text: string) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  // Name: first short label-free line near the top that looks like a name
  let fullName: string | undefined;
  const labelRe = /^(resume|curriculum|vitae|cv|profile|contact|email|phone|summary|objective|experience|education|skills|projects|certifications?)\b/i;
  for (let i = 0; i < Math.min(8, lines.length); i++) {
    const l = lines[i];
    if (
      l.length >= 3 && l.length <= 50 && !labelRe.test(l) && !l.includes("@") &&
      !/\d{4}/.test(l) && /^[A-Za-z .'-]+$/.test(l)
    ) {
      fullName = l;
      break;
    }
  }

  let phone: string | undefined;
  const phoneMatch = text.match(/(\+?\d[\d\s().-]{7,}\d)/);
  if (phoneMatch) phone = phoneMatch[1].trim();

  let location: string | undefined;
  const locMatch = text.match(
    /\b([A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+)*),?\s*(?:India|IN|USA|US|UK|Canada|Germany|Singapore|Australia)\b/
  );
  if (locMatch) location = locMatch[0].replace(/,\s*$/, "").trim();

  let degree: string | undefined;
  const degreePatterns: [RegExp, string][] = [
    [/\bb\.?tech\b|\bbachelor of technology\b/i, "B.Tech"],
    [/\bb\.[?e]\b(?!conomy)|\bbachelor of engineering\b/i, "B.E"],
    [/\bb\.?sc\b|\bbachelor of science\b/i, "B.Sc"],
    [/\bb\.?ca\b/i, "BCA"],
    [/\bb\.?com\b/i, "B.Com"],
    [/\bm\.?tech\b/i, "M.Tech"],
    [/\bm\.?sc\b/i, "M.Sc"],
    [/\bm\.?ca\b/i, "MCA"],
    [/\bm\.?ba\b/i, "MBA"],
    [/\bm\.?s\b/i, "M.S"],
  ];
  for (const [re, name] of degreePatterns) {
    if (re.test(text)) {
      degree = name;
      break;
    }
  }

  let branch: string | undefined;
  const branchPatterns: [RegExp, string][] = [
    [/\bcomputer science\b|\bcse\b/i, "Computer Science"],
    [/\binformation technology\b/i, "Information Technology"],
    [/\belectronics and communication\b|\bece\b/i, "Electronics and Communication"],
    [/\belectrical engineering\b|\beee\b/i, "Electrical Engineering"],
    [/\bmechanical engineering\b/i, "Mechanical Engineering"],
    [/\bcivil engineering\b/i, "Civil Engineering"],
    [/\bdata science\b/i, "Data Science"],
    [/\bartificial intelligence\b/i, "Artificial Intelligence"],
  ];
  for (const [re, name] of branchPatterns) {
    if (re.test(text)) {
      branch = name;
      break;
    }
  }

  let graduationYear: number | null = null;
  const yearMatches = text.match(/\b(20[0-2]\d)\b/g);
  if (yearMatches) {
    const years = yearMatches.map(Number).filter((y) => y >= 2015 && y <= 2035);
    if (years.length) graduationYear = Math.max(...years);
  }

  let college: string | undefined;
  const collegeMatch = text.match(
    /\b((?:[A-Z][A-Za-z&' ]+)*)(?:college|university|institute(?: of technology)?|school of engineering)\b/
  );
  if (collegeMatch) college = collegeMatch[0].trim();

  const experience: { company: string; role: string; duration?: string; description?: string }[] = [];
  const expLines = extractSection(text, ["experience", "work experience", "professional experience", "employment"]);
  for (const line of expLines) {
    const dateRange = line.match(
      /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}\s*[-–to]+\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d{4}|present))/i
    );
    const atCompany = line.match(/^(.{2,40}?)\s+(?:at|@|,)\s+(.{2,40})$/i);
    if (atCompany) {
      experience.push({
        role: atCompany[1].trim(),
        company: atCompany[2].trim().replace(/[,|]\s*$/, ""),
        duration: dateRange ? dateRange[1] : undefined,
      });
    }
    if (experience.length >= 5) break;
  }

  const projects: { title: string; description?: string }[] = [];
  const projLines = extractSection(text, ["projects", "personal projects", "academic projects"]);
  for (const line of projLines) {
    const words = line.split(" ").length;
    if (words >= 2 && words <= 12 && !projects.some((p) => p.title === line)) {
      projects.push({ title: line });
    }
    if (projects.length >= 6) break;
  }

  const certifications: { name: string }[] = [];
  const certLines = extractSection(text, ["certifications?", "courses and certifications?", "licenses"]);
  for (const line of certLines) {
    if (line.length >= 4 && line.length <= 80 && !certifications.some((c) => c.name === line)) {
      certifications.push({ name: line });
    }
    if (certifications.length >= 6) break;
  }

  const skills = extractSkills(text);

  return {
    full_name: fullName,
    phone,
    location,
    degree,
    branch,
    college,
    graduation_year: graduationYear,
    skills,
    programming_languages: skills.filter((s) =>
      ["javascript", "typescript", "python", "java", "c++", "c#", "go", "rust", "php", "ruby", "kotlin", "swift", "sql"].includes(s)
    ),
    preferred_roles: [] as string[],
    certifications,
    projects,
    experience,
  };
}

// ---------- Handler ----------

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader || !req.headers.get("apikey")) {
      return jsonError("Missing authorization", 401);
    }

    const { userId, path } = await req.json();
    if (!userId || !path || typeof userId !== "string" || typeof path !== "string") {
      return jsonError("Missing userId or path", 400);
    }

    // The caller's token must belong to the folder owner
    const token = authHeader.replace("Bearer ", "");
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user || userData.user.id !== userId) {
      return jsonError("Not authorized to parse this file", 403);
    }

    // Path must stay inside the caller's own folder
    if (!path.startsWith(`${userId}/`)) {
      return jsonError("Not authorized to parse this file", 403);
    }

    const { data: blob, error: dlErr } = await supabaseAdmin.storage.from("resumes").download(path);
    if (dlErr || !blob) {
      return jsonError("Could not read the uploaded file", 404);
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const isPdf = path.toLowerCase().endsWith(".pdf") || blob.type === "application/pdf";
    const isDocx = path.toLowerCase().endsWith(".docx");

    let rawText = "";
    if (isPdf) {
      rawText = await extractPdfText(bytes);
    } else if (isDocx) {
      rawText = await extractDocxText(bytes);
    } else {
      return jsonError("Unsupported file type", 400);
    }

    const text = cleanText(rawText);
    if (text.length < 30) {
      return new Response(
        JSON.stringify({
          error:
            "Could not extract readable text from this file. It may be a scanned image or use unusual encoding. You can enter your details manually instead.",
          partial: true,
          skills: [],
          programming_languages: [],
          preferred_roles: [],
          certifications: [],
          projects: [],
          experience: [],
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const fields = extractFields(text);
    return new Response(JSON.stringify(fields), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Parsing failed", 500);
  }
});
