"""Regression checks for factual, crawlable MATE non-brand discovery guides."""
from pathlib import Path
from xml.etree import ElementTree as ET
import json
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]

class NonbrandGuideTests(unittest.TestCase):
    CASES = (
        ("guide-sitter-vs-daycare.html", "sitemap.xml", "index.html", "https://care.kosodatemate.jp/guide-sitter-vs-daycare.html"),
        ("spark/guide-programming-class-choice.html", "spark/sitemap.xml", "spark/index.html", "https://spark.kosodatemate.jp/guide-programming-class-choice.html"),
        ("guide-tokyo-babysitter-choice.html", "sitemap.xml", "index.html", "https://care.kosodatemate.jp/guide-tokyo-babysitter-choice.html"),
        ("spark/guide-tokyo-kids-classes.html", "spark/sitemap.xml", "spark/index.html", "https://spark.kosodatemate.jp/guide-tokyo-kids-classes.html"),
    )
    def test_guides_have_indexable_source_and_real_navigation(self):
        hub = (ROOT / "guides.html").read_text(encoding="utf-8")
        for page, sitemap, home, url in self.CASES:
            with self.subTest(page=page):
                source = (ROOT / page).read_text(encoding="utf-8")
                self.assertIn('<meta name="robots" content="index,follow', source)
                self.assertIn(f'<link rel="canonical" href="{url}">', source)
                self.assertIn("<h1>", source)
                self.assertIn("公式", source)
                self.assertIn('<script type="application/ld+json">', source)
                raw_json = source.split('<script type="application/ld+json">', 1)[1].split('</script>', 1)[0]
                data = json.loads(raw_json)
                self.assertEqual(data["@type"], "Article")
                self.assertEqual(data["mainEntityOfPage"], url)
                urls = [loc.text for loc in ET.parse(ROOT / sitemap).iter() if loc.tag.endswith("}loc")]
                self.assertIn(url, urls)
                self.assertIn(Path(page).name, (ROOT / home).read_text(encoding="utf-8"))
                self.assertIn(Path(page).name, hub)
                llms = ROOT / ('spark/llms.txt' if page.startswith('spark/') else 'llms.txt')
                self.assertIn(url, llms.read_text(encoding='utf-8'))
    def test_age_fit_guide_connects_comparison_to_existing_guides(self):
        path=ROOT / "spark/guide-lesson-age-fit.html"
        source=path.read_text(encoding="utf-8")
        self.assertIn('id="age-questions"',source)
        self.assertIn("年齢で一律に開始を勧める表ではなく",source)
        for target in ("guide-lessons-age-one.html","guide-lessons-age-two.html",
                       "guide-lessons-age-three.html","school-directory.html",
                       "guide-lesson-total-cost.html"):
            self.assertIn('href="'+target+'"',source)
            self.assertTrue((path.parent/target).is_file(),target)
        self.assertIn('scope="row"',source)
        self.assertIn('"dateModified":"2026-12-08"',source)
        self.assertIn('href="guide-lesson-trial-review.html#trial-comparison-title"',source)
        self.assertIn('id="trial-comparison-title"',(path.parent/"guide-lesson-trial-review.html").read_text(encoding="utf-8"))
        self.assertIn("mate_guide_consult_click",source)
        self.assertIn("source_page:location.pathname",source)
        self.assertIn('href="https://care.kosodatemate.jp/consult.html?service=SPARK"',source)

    def test_choice_guide_links_decision_tools_and_explains_travel_example(self):
        source=(ROOT/"spark/guide-lessons-choice.html").read_text(encoding="utf-8")
        for target in ("guide-lesson-age-fit.html#age-questions",
                       "guide-lesson-trial-review.html#trial-comparison-title",
                       "guide-lesson-total-cost.html"):
            self.assertIn('href="'+target+'"',source)
            self.assertTrue((ROOT/"spark"/target.split("#")[0]).is_file())
        self.assertIn("仮の条件",source)
        self.assertIn("月4回ならそれぞれ6時間と8時間",source)
        self.assertIn('"dateModified":"2026-12-08"',source)

    def test_trial_comparison_sheet_is_static_and_links_existing_tools(self):
        path=ROOT / "spark/guide-lesson-trial-review.html"
        source=path.read_text(encoding="utf-8")
        section=source.split('aria-labelledby="trial-comparison-title"',1)[1].split("</section>",1)[0]
        self.assertIn("2つの教室を比較する記入用シート",section)
        self.assertIn("未確認",section)
        self.assertEqual(section.count('scope="row"'),6)
        self.assertNotIn("<input",section)
        self.assertNotIn("<form",section)
        self.assertNotIn("<textarea",section)
        for target in ("guide-lesson-total-cost.html","guide-lesson-age-fit.html","school-directory.html"):
            self.assertIn('href="'+target+'"',section)
            self.assertTrue((path.parent/target).is_file(),target)

    def test_infant_quote_comparison_is_static_and_connects_to_existing_cost_tool(self):
        source = (ROOT / "guide-infant-babysitter-first-use.html").read_text(encoding="utf-8")
        section = source.split('aria-labelledby="infant-quote-compare-title"',1)[1].split("</section>",1)[0]
        self.assertEqual(section.count('scope="row"'),6)
        self.assertIn("未確認",section)
        self.assertIn("安全性を保証するものではありません",section)
        self.assertNotIn("<input",section)
        self.assertNotIn("<form",section)
        self.assertIn('href="guide-sitter-hourly-cost.html#sitter-cost-estimator"',section)
        self.assertIn('id="sitter-cost-estimator"',(ROOT / "guide-sitter-hourly-cost.html").read_text(encoding="utf-8"))
        self.assertIn('href="sitter-directory.html"',section)
        self.assertIn('"dateModified":"2026-12-04"',source)

    def test_shared_guide_hub_exposes_all_three_directories_and_one_year_guide(self):
        hub=(ROOT / "guides.html").read_text(encoding="utf-8")
        for href in ("sitter-directory.html","https://spark.kosodatemate.jp/school-directory.html",
                     "https://play.kosodatemate.jp/experiences",
                     "https://spark.kosodatemate.jp/guide-lessons-age-one.html"):
            self.assertIn('href="'+href+'"',hub)
        for sitemap,page in (("sitemap.xml","guide-infant-babysitter-first-use.html"),
                             ("spark/sitemap.xml","guide-lesson-trial-review.html"),
                             ("spark/sitemap.xml","guide-lesson-age-fit.html"),
                             ("spark/sitemap.xml","guide-lessons-choice.html"),
                             ("spark/sitemap.xml","guide-lessons-age-one.html")):
            ns={"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
            url=next(x for x in ET.parse(ROOT / sitemap).findall("s:url",ns)
                     if x.findtext("s:loc",namespaces=ns).endswith("/"+page))
            source=(ROOT / (("spark/" if sitemap.startswith("spark/") else "")+page)).read_text(encoding="utf-8")
            date=url.findtext("s:lastmod",namespaces=ns)
            self.assertIsNotNone(date)
            self.assertIn('"dateModified":"'+date+'"',source)

    def test_care_safety_guides_reference_public_authorities_without_guarantees(self):
        gov="https://www.cfa.go.jp/policies/hoiku/ninkagai/tsuuchi/babysitter/"
        choice=(ROOT / "guide-sitter-choice.html").read_text(encoding="utf-8")
        infant=(ROOT / "guide-infant-babysitter-first-use.html").read_text(encoding="utf-8")
        for source in (choice,infant):
            self.assertIn('href="'+gov+'"',source)
            self.assertIn("必ず",source)
            self.assertIn("本人",source)
            self.assertIn("安全性",source)
            self.assertIn('"dateModified":"2026-12-04"',source)
        self.assertIn('href="https://matching-site-guideline.jp/findings.html"',choice)
        self.assertIn("個々の保育者の安全性を保証するものではありません",choice)
        self.assertIn('id="public-safety-check-title"',choice)
        self.assertIn('href="guide-sitter-choice.html#public-safety-check-title"',infant)
        self.assertIn('href="guide-infant-babysitter-first-use.html"',choice)
        ns={"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
        urls={u.findtext("s:loc",namespaces=ns):u.findtext("s:lastmod",namespaces=ns) for u in ET.parse(ROOT / "sitemap.xml").findall("s:url",ns)}
        for page in ("guide-sitter-choice.html","guide-infant-babysitter-first-use.html"):
            self.assertEqual(urls["https://care.kosodatemate.jp/"+page],"2026-12-04")

    def test_founder_primary_profile_has_visible_discovery_links(self):
        profile=(ROOT / "operator.html").read_text(encoding="utf-8")
        self.assertIn('id="mate-projects"',profile)
        data=json.loads(profile.split('<script type="application/ld+json">',1)[1].split('</script>',1)[0])
        self.assertEqual(data["@type"],"ProfilePage")
        self.assertEqual(data["mainEntity"]["name"],"斎藤幸輔")
        self.assertEqual(data["mainEntity"]["url"],"https://care.kosodatemate.jp/operator.html")
        self.assertEqual(data["dateModified"],"2026-12-09")
        for url in ("https://care.kosodatemate.jp/sitter-directory.html","https://spark.kosodatemate.jp/school-directory.html","https://play.kosodatemate.jp/experiences"):
            self.assertIn('href="'+url+'"',profile)
        for path in ("index.html","guides.html","spark/index.html","spark/operator.html"):
            source=(ROOT/path).read_text(encoding="utf-8")
            links = re.findall(r'<a href="([^"]+)">([^<]*)</a>',source)
            self.assertTrue(any(href in ("operator.html","https://care.kosodatemate.jp/operator.html")
                                and "斎藤幸輔" in label for href,label in links),path)
        ns={"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
        node=next(x for x in ET.parse(ROOT/"sitemap.xml").findall("s:url",ns) if x.findtext("s:loc",namespaces=ns)=="https://care.kosodatemate.jp/operator.html")
        self.assertEqual(node.findtext("s:lastmod",namespaces=ns),data["dateModified"])

    def test_business_approved_example_uses_current_public_data_and_fails_closed(self):
        source=(ROOT/"business.html").read_text(encoding="utf-8")
        self.assertIn('id="approved-listing-example" hidden',source)
        self.assertIn("fetch('data.json',{cache:'no-store',credentials:'same-origin'})",source)
        self.assertIn("r.verified===true",source)
        self.assertIn("r.status==='掲載許可'",source)
        self.assertIn("textContent=row.name",source)
        self.assertIn("'provider.html?id='+encodeURIComponent(row.id)",source)
        self.assertIn("box.hidden=false",source)
        self.assertIn("No approved example is displayed",source)
        self.assertIn("事業者未確認・未承認の紹介",source)
        self.assertNotIn("mate_care_3a29e1c1eb6f4f1b",source)
        self.assertNotIn("株式会社ポピンズシッター",source)

    def test_cost_comparison_is_private_and_requires_matching_scope(self):
        for base,page in (("","guide-sitter-hourly-cost.html"),("spark/","guide-lesson-total-cost.html")):
            source=(ROOT/(base+page)).read_text(encoding="utf-8")
            script=(ROOT/(base+"assets/mate-cost-estimator.js")).read_text(encoding="utf-8")
            for attr in ("data-cost-compare hidden","data-cost-save disabled","data-cost-clear disabled","data-cost-comparison"):
                self.assertIn(attr,source)
            self.assertIn("current.scope !== baseline.scope",script)
            self.assertIn("baseline = {cost:current.cost,scope:current.scope}",script)
            self.assertIn("baseline = null",script)
            self.assertIn("Math.round(current.cost) - Math.round(baseline.cost)",script)
            self.assertNotIn("localStorage",script)
            self.assertNotIn("sessionStorage",script)
            self.assertNotIn("fetch(",script)
            self.assertNotIn("sendBeacon",script)
            self.assertIn('"dateModified":"2026-12-12"',source)
            ns={"s":"http://www.sitemaps.org/schemas/sitemap/0.9"}
            node=next(x for x in ET.parse(ROOT/(base+"sitemap.xml")).findall("s:url",ns) if x.findtext("s:loc",namespaces=ns).endswith("/"+page))
            self.assertEqual(node.findtext("s:lastmod",namespaces=ns),"2026-12-12")

    def test_tokyo_examples_match_public_unapproved_editorial_sources(self):
        cases = (
            ("guide-tokyo-babysitter-choice.html", "editorial-care.json",
             ("https://akamon-mammy.com", "https://byojihoiku.florence.or.jp", "https://smartsitter.jp")),
            ("spark/guide-tokyo-kids-classes.html", "spark/editorial-schools.json",
             ("https://arschool.co.jp/", "https://gajyuku.com/", "https://www.rox.co.jp/kids_education/")),
        )
        for page, source, urls in cases:
            with self.subTest(page=page):
                html = (ROOT / page).read_text(encoding="utf-8")
                records = json.loads((ROOT / source).read_text(encoding="utf-8"))
                by_url = {str(row.get("url", "")).rstrip("/"): row for row in records}
                for url in urls:
                    self.assertIn(url, html)
                    row = by_url.get(url.rstrip("/"))
                    self.assertIsNotNone(row, url)
                    self.assertEqual(row["region"], "東京都")
                    self.assertIs(row["editorial"], True)
                    self.assertIs(row["approved"], False)
                self.assertIn("事業者による掲載承認", html)

if __name__ == "__main__":
    unittest.main()
