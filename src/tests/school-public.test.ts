import test from "node:test";
import assert from "node:assert/strict";
import { SchoolService } from "../services/school.service";
import { emailTemplates } from "../utils/email-templates";

const school = {
  id: "s-1",
  name: "Kings College",
  slug: "kings-college",
  logoUrl: "https://res.cloudinary.com/demo/crest.png",
  motto: "Knowledge is Light",
  city: "Ikeja",
  state: "Lagos",
  schoolTheme: { primaryColor: "#7f1d1d", font: "Inter" },
  isActive: true,
  contactEmail: "office@kings.test",
  contactPhone: "+2348000000000",
  bankAccountNumber: "0123456789",
  principalName: "Dr Ade",
  principalSignatureUrl: "https://res.cloudinary.com/demo/sign.png",
  schoolStampUrl: "https://res.cloudinary.com/demo/stamp.png",
};

test("a school's public profile carries only what its login page shows", () => {
  assert.deepEqual(SchoolService.toPublicProfile(school), {
    name: "Kings College",
    slug: "kings-college",
    logoUrl: "https://res.cloudinary.com/demo/crest.png",
    motto: "Knowledge is Light",
    city: "Ikeja",
    state: "Lagos",
    primaryColor: "#7f1d1d",
  });
});

test("a suspended or missing school has no public profile", () => {
  assert.equal(SchoolService.toPublicProfile({ ...school, isActive: false }), null);
  assert.equal(SchoolService.toPublicProfile(null), null);
});

test("a colour that is not a plain hex code is left out", () => {
  const profile = SchoolService.toPublicProfile({ ...school, schoolTheme: { primaryColor: "red; background:url(x)" } });
  assert.equal(profile?.primaryColor, "");
  assert.equal(SchoolService.toPublicProfile({ ...school, schoolTheme: null })?.primaryColor, "");
});

test("the welcome email links to the school's own login page", () => {
  const original = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = "https://www.leoned.ng/";
  try {
    const { html } = emailTemplates.getSchoolWelcome("Mrs Admin", "Kings College", "kings-college");
    assert.match(html, /href="https:\/\/www\.leoned\.ng\/s\/kings-college"/);
    // The old links pointed at a subdomain and a login page that do not exist
    assert.doesNotMatch(html, /kings-college\.leoned\.app|leoned\.app\/login/);
  } finally {
    if (original === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = original;
  }
});
