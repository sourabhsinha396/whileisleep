---
title: Knowledge base
description: Write articles that visitors can read and the AI answers from.
seo_title: Build an AI knowledge base
seo_description: Write help articles that visitors read in the chat widget and the AI agent answers from. How to structure them so the right part is found.
---

Articles do two jobs: visitors read them in the widget's **Help** tab, and the AI searches them before it answers.

## Write an article

1. Open **Knowledge base** and add an article.
2. Give it the title a customer would search for, like "How long does shipping take?".
3. Write the body, and save it as published. Drafts are not shown, and the AI doesn't read them.
4. To offer it before a visitor writes, tick **Show in the chat**. Up to three articles show under the greeting of a new chat.

## Import from your website

Already have help pages? Click **Import from website** and give the address of your help section, like `https://example.com/help`. Each page under that address, up to 100, becomes a published article. Menus, footers and pictures are left out.

- **Import again** whenever your site changes. Pages already imported are updated, not added twice.
- **Your edits are kept.** Once you change an imported article here, a new import leaves it as you wrote it.
- **Pages your robots.txt blocks are skipped.**
- **Some sites build their pages in the browser** with JavaScript. They have no text to read, and the import says so; add those articles by hand.

## Write so that the AI finds it

A small help center, up to about 30,000 characters, is read whole by the AI before every answer, so nothing in it is missed. A bigger one is split into passages at their headings, and the AI gets the passages that fit the question. It searches with the visitor's words and with the question rewritten in full, so follow-ups like "and for Europe?" and other wordings still find the right page.

If your AI uses an OpenAI, OpenRouter or Gemini key, a bigger help center is also searched by meaning: "I can't get in" finds your page about signing in, even with no word in common. This uses your key once per passage when an article is saved, and a tiny amount per question; it costs well under a cent for most help centers. With only a Claude key, search matches words.

- **One topic per article,** with a heading for each part.
- **Use the words your customers use.** Search by meaning helps, but naming other words for the same thing still helps most.
- **Each part should make sense alone.** "It takes 5 days" is lost without its heading; "Shipping to Canada takes 5 days" is not.
- **Write out exceptions and numbers.** The AI doesn't fill gaps.
- **Describe images.** The AI reads the description, not the picture.

## Images

Images in articles are kept in your own storage, so connect a bucket under **Settings › Storage** first. Without one, articles are text. Cloudflare R2, AWS S3 and others that work like S3 fit.

> [!WARNING]
> Files in that bucket can be opened by anyone who has the link. Don't put private documents in it.
