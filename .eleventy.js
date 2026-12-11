const markdownIt = require("markdown-it");
const markdownItFootnote = require("markdown-it-footnote");

module.exports = function(eleventyConfig) {
  // Renders [^1] footnote markers and their reference list properly.
  eleventyConfig.setLibrary("md", markdownIt({ html: true }).use(markdownItFootnote));

  eleventyConfig.addPassthroughCopy("src/images");
  eleventyConfig.addPassthroughCopy("src/admin");
  // Rebuild Playbook funnel pages are plain HTML, copied as they are.
  eleventyConfig.addPassthroughCopy("src/playbook");
  eleventyConfig.addPassthroughCopy("src/built-by-boltz");
  eleventyConfig.addPassthroughCopy({ "src/index.html": "index.html" });
  eleventyConfig.addFilter("date", (value, format) => {
    const d = new Date(value);
    if (isNaN(d)) return "";
    if (format === "yyyy-LL-dd") {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return y + "-" + m + "-" + day;
    }
    return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  });

  // Builds FAQPage structured data from a post's rendered HTML.
  // Finds the H2 whose text starts with "FAQ" or "Frequently Asked", then reads
  // question/answer pairs until the next H2. Handles both formats used on the blog:
  //   ### Question?            (H3 heading, answer in the paragraphs after it)
  //   **Question?**            (bold line, answer on the next line in the same paragraph)
  // Returns a JSON string, or "" when the post has no FAQ section.
  eleventyConfig.addFilter("faqSchema", (html) => {
    if (!html) return "";
    const strip = (s) => s
      .replace(/<sup[\s\S]*?<\/sup>/gi, "")
      .replace(/<[^>]+>/g, "")
      .replace(/\[\d+\](\[\d+\])*/g, "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
    const start = html.search(/<h2[^>]*>\s*(FAQs?|Frequently Asked Questions)\s*<\/h2>/i);
    if (start === -1) return "";
    let section = html.slice(start).replace(/^<h2[^>]*>[\s\S]*?<\/h2>/i, "");
    const next = section.search(/<h2[^>]*>/i);
    if (next !== -1) section = section.slice(0, next);

    const pairs = [];
    if (/<h3[^>]*>/i.test(section)) {
      const parts = section.split(/<h3[^>]*>/i).slice(1);
      parts.forEach((part) => {
        const [q, rest] = part.split(/<\/h3>/i);
        const a = strip(rest || "");
        if (q && a) pairs.push([strip(q), a]);
      });
    } else {
      const re = /<p>\s*<strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/p>/gi;
      let m;
      while ((m = re.exec(section)) !== null) {
        const q = strip(m[1]);
        const a = strip(m[2]);
        if (q && a) pairs.push([q, a]);
      }
    }
    if (!pairs.length) return "";
    return JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      "mainEntity": pairs.map(([q, a]) => ({
        "@type": "Question",
        "name": q,
        "acceptedAnswer": { "@type": "Answer", "text": a }
      }))
    });
  });

  eleventyConfig.addPassthroughCopy("src/robots.txt");
  eleventyConfig.addCollection("posts", (collectionApi) => {
    return collectionApi.getFilteredByGlob("src/blog/posts/*.md").sort((a, b) => {
      return b.date - a.date;
    });
  });
  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes"
    },
    templateFormats: ["njk", "md"],
    htmlTemplateEngine: "njk",
    markdownTemplateEngine: "njk"
  };
};
