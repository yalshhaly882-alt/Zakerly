export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const { prompt, schedule, images, mode, subject } = req.body || {};
    if (Array.isArray(images) && images.length > 4) {
      return res.status(400).json({ error: "Maximum 4 images allowed per request" });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(200).json({ reply: "خطأ: GEMINI_API_KEY مش متضاف في Vercel." });
    }

    const parts = [];
    const hasImages = Array.isArray(images) && images.length > 0;

    if (mode === "extract_questions") {
      parts.push({
        text: `أنت مساعد أكاديمي لمنصة "ذاكرلي". استخرج أسئلة الاختيار من متعدد من الصور المرفقة لمادة "${subject || "عام"}".
أرجع JSON فقط بدون أي نص إضافي أو علامات markdown بالشكل:
{"questions":[{"question":"","options":["","","",""],"correctIndex":0,"explanation":""}]}`
      });
    } else {
      const sys = hasImages
        ? `أنت مساعد مذاكرة ذكي لمنصة "ذاكرلي". لخّص الصور وفسّرها بالعربي المصري البسيط. الجدول: ${JSON.stringify(schedule || [])}`
        : `أنت مساعد مذاكرة ذكي لمنصة "ذاكرلي". جاوب بالعربي المصري البسيط والمختصر. الجدول: ${JSON.stringify(schedule || [])}`;
      parts.push({ text: `${sys}\n\n${prompt || "لخّص الصور دي."}` });
    }

    if (hasImages) {
      for (const img of images.slice(0, 4)) {
        if (typeof img === "string" && img.startsWith("data:")) {
          const m = img.match(/^data:([^;]+);base64,(.+)$/);
          if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
        } else if (img && img.mimeType && img.data) {
          parts.push({ inline_data: { mime_type: img.mimeType, data: img.data } });
        }
      }
    }

    const models = [
      "gemini-3.8-flash",
      "gemini-2.5-flash",
      "gemini-2.0-flash-lite",
      "gemini-1.5-flash"
    ];

    let lastError = "";
    for (const model of models) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts }] })
        }
      );
      const data = await r.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (r.ok && text) {
        if (mode === "extract_questions") {
          try {
            const parsed = JSON.parse(text.replace(/```json|```/gi, "").trim());
            if (Array.isArray(parsed.questions)) {
              return res.status(200).json({ questions: parsed.questions, reply: text });
            }
          } catch {}
        }
        return res.status(200).json({ reply: text });
      }
      lastError = data?.error?.message || `HTTP ${r.status}`;
    }

    return res.status(200).json({
      reply: `خطأ من Gemini: ${lastError || "مفيش موديل متاح للمفتاح ده"}`
    });
  } catch (err) {
    return res.status(200).json({ reply: `خطأ في السيرفر: ${err.message}` });
  }
}
