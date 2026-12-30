import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseMailchimpFormAction } from "@/lib/site/home";
import { SignupBand } from "./signup-band";

describe("homepage Mailchimp form", () => {
  it("posts optional names, required email and the audience spam check directly to Mailchimp", () => {
    const action = "https://example.us7.list-manage.com/subscribe/post?u=abc&id=def";
    const form = parseMailchimpFormAction(action);
    const html = renderToStaticMarkup(createElement(SignupBand, { form }));
    expect(html).toContain('action="' + action.replace("&", "&amp;") + '"');
    expect(html).toContain('method="post"');
    const fields = html.match(/<input[^>]*>/g) ?? [];
    expect(fields).toHaveLength(4);
    for (const [name, autocomplete] of [
      ["FNAME", "given-name"],
      ["LNAME", "family-name"],
      ["EMAIL", "email"],
    ]) {
      const input = fields.find((field) => field.includes(`name="${name}"`));
      expect(input?.toLowerCase()).toContain(`autocomplete="${autocomplete}"`);
      expect(input?.includes("required")).toBe(name === "EMAIL");
    }
    expect(html).toContain('name="b_abc_def"');
  });

  it("does not render a form without a valid destination", () => {
    const html = renderToStaticMarkup(createElement(SignupBand, { form: null }));
    expect(html).not.toContain("<form");
  });
});
