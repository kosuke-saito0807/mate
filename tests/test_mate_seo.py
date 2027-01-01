"""Guardrails for SEO release: avoid fictional listing claims and broken sitemap paths."""
import json
import re
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]

class SeoLaunchTests(unittest.TestCase):
    def test_infant_sitter_guide_is_distinct_indexable_and_leads_to_real_services(self):
        rel = "guide-infant-babysitter-first-use.html"
        url = "https://care.kosodatemate.jp/" + rel
        html = (ROOT / rel).read_text(encoding="utf-8")
        self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">', html)
        self.assertEqual(html.count('<link rel="canonical" href="' + url + '">'), 1)
        self.assertIn("<h1>0歳児のベビーシッターは何か月から？", html)
        self.assertIn('<meta name="description"', html)
        match = re.search(r'<script type="application/ld\+json">([^<]+)</script>', html)
        self.assertIsNotNone(match)
        content = json.loads(match.group(1))
        article = next(n for n in content["@graph"] if n["@type"] == "Article")
        self.assertEqual(article["mainEntityOfPage"], url)
        self.assertEqual(article["publisher"]["name"], "NextEdu")
        for token in ("受け入れ月齢", "乳児対応", "ミルク", "睡眠", "保険", "最低利用時間", "緊急連絡"):
            self.assertIn(token, html)
        self.assertIn('href="sitter-directory.html"', html)
        self.assertIn('href="https://care.kosodatemate.jp/consult.html?service=CARE&amp;inquiry=infant-first"', html)
        self.assertIn("予約や空きの確約はできません", html)
        self.assertIn("mate_guide_consult_click", html)
        sitemap = ET.parse(ROOT / "sitemap.xml")
        urls = [n.text for n in sitemap.iter() if n.tag.endswith("loc")]
        self.assertEqual(urls.count(url), 1)
        for source in ("index.html", "guides.html", "guide-sitter-first-visit.html", "guide-sitter-vs-daycare.html"):
            self.assertIn(rel, (ROOT / source).read_text(encoding="utf-8"), source)
        self.assertIn(url, (ROOT / "llms.txt").read_text(encoding="utf-8"))

    def test_care_infant_guide_connects_to_play_baby_experience_without_booking_claims(self):
        play_url = "https://play.kosodatemate.jp/guide-baby-first-experience"
        care = (ROOT / "guide-infant-babysitter-first-use.html").read_text(encoding="utf-8")
        hub = (ROOT / "guides.html").read_text(encoding="utf-8")
        self.assertEqual(care.count('href="' + play_url + '"'), 1)
        self.assertEqual(hub.count('href="' + play_url + '"'), 1)
        for page in (care, hub):
            self.assertIn("対象月齢", page)
            self.assertIn("主催者の公式", page)
        self.assertIn("シッターに赤ちゃんを預けることと、親子で体験に参加することは別", care)
        self.assertIn("相談だけで予約や参加が成立することはありません", care)
        self.assertNotIn("play-listing.html#claim=editorial-", care)
        self.assertNotIn("editorial_owner_claim", hub)

    def test_two_year_old_lesson_guide_is_discoverable(self):
        url="https://spark.kosodatemate.jp/guide-lessons-age-two.html"
        page=(ROOT/"spark/guide-lessons-age-two.html").read_text(encoding="utf-8")
        self.assertIn('<link rel="canonical" href="'+url+'">',page)
        self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">',page)
        self.assertIn('application/ld+json',page)
        self.assertIn('2歳',page)
        self.assertIn(url,(ROOT/"spark/sitemap.xml").read_text(encoding="utf-8"))
        self.assertIn("guide-lessons-age-two.html",(ROOT/"spark/index.html").read_text(encoding="utf-8"))
        self.assertIn(url,(ROOT/"guides.html").read_text(encoding="utf-8"))
        self.assertIn(url,(ROOT/"spark/llms.txt").read_text(encoding="utf-8"))
        self.assertIn("MATE SPARKで習い事を探す",page)

    def test_new_cost_guides_are_indexable_and_connected(self):
        cases = [
            ("guide-sitter-hourly-cost.html", "https://care.kosodatemate.jp/guide-sitter-hourly-cost.html", "index.html", "sitemap.xml"),
            ("spark/guide-lesson-total-cost.html", "https://spark.kosodatemate.jp/guide-lesson-total-cost.html", "spark/index.html", "spark/sitemap.xml"),
        ]
        hub = (ROOT / "guides.html").read_text(encoding="utf-8")
        for path, url, homepage, sitemap in cases:
            with self.subTest(path=path):
                html = (ROOT / path).read_text(encoding="utf-8")
                self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">', html)
                self.assertIn('<link rel="canonical" href="' + url + '">', html)
                self.assertIn('<meta name="description"', html)
                self.assertIn('application/ld+json', html)
                self.assertIn('https://care.kosodatemate.jp/operator.html', html)
                self.assertIn(path.split("/")[-1], (ROOT / homepage).read_text(encoding="utf-8"))
                self.assertIn(url, (ROOT / sitemap).read_text(encoding="utf-8"))
                self.assertIn(url, hub if path.startswith("spark/") else hub.replace('href="guide-sitter-hourly-cost.html"', 'href="'+url+'"'))
                self.assertNotIn("空きがある",html)

    def test_founder_search_identity_and_cross_service_links(self):
        operator=(ROOT/"operator.html").read_text(encoding="utf-8")
        self.assertIn("斎藤幸輔",operator)
        self.assertIn("Kosuke Saito",operator)
        self.assertIn("<title>斎藤幸輔",operator)
        self.assertIn('<link rel="canonical" href="https://care.kosodatemate.jp/operator.html">',operator)
        blocks=re.findall(r'<script type="application/ld\+json">(.*?)</script>',operator,re.S)
        self.assertEqual(len(blocks),1)
        data=json.loads(blocks[0])
        self.assertEqual(data["@type"],"ProfilePage")
        self.assertEqual(data["mainEntity"]["name"],"斎藤幸輔")
        self.assertEqual(data["mainEntity"]["url"],"https://care.kosodatemate.jp/operator.html")
        for path in ("index.html","spark/index.html","spark/operator.html"):
            html=(ROOT/path).read_text(encoding="utf-8")
            self.assertIn("斎藤幸輔",html,path)
            self.assertIn("operator.html",html,path)
        llms=(ROOT/"llms.txt").read_text(encoding="utf-8")
        self.assertIn("斎藤幸輔",llms)

    def test_all_guide_publishers_have_official_operator_identity(self):
        paths=(
            "guides.html", "guide-sitter-choice.html",
            "guide-family-outing.html", "guide-sitter-first-visit.html",
            "guide-baby-outing-prep.html", "guide-sitter-fees-check.html",
            "guide-weekend-family-event.html",
            "spark/guide-lessons-choice.html",
            "spark/guide-lesson-trial-review.html",
            "spark/guide-lesson-age-fit.html",
        )
        for path in paths:
            with self.subTest(path=path):
                html=(ROOT/path).read_text(encoding="utf-8")
                match=re.search(r'<script type="application/ld\+json">(.*?)</script>',html,re.S)
                self.assertIsNotNone(match)
                data=json.loads(match.group(1))
                nodes=data if isinstance(data,list) else [data]
                primary=next((node for node in nodes if node.get("publisher",{}).get("name")=="NextEdu"),None)
                self.assertIsNotNone(primary)
                self.assertEqual(primary["publisher"]["url"],"https://care.kosodatemate.jp/operator.html")
                self.assertEqual(primary["publisher"]["founder"]["name"],"斎藤幸輔")

    def test_home_canonicals_and_structured_data(self):
        for rel, url in [
            ("index.html", "https://care.kosodatemate.jp/"),
            ("spark/index.html", "https://spark.kosodatemate.jp/"),
        ]:
            with self.subTest(path=rel):
                html = (ROOT / rel).read_text(encoding="utf-8")
                self.assertIn('<link rel="canonical" href="' + url + '">', html)
                self.assertIn('<meta property="og:url" content="' + url + '">', html)
                self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">', html)
                matches = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
                self.assertEqual(len(matches), 2)
                nodes = [json.loads(block) for block in matches]
                websites = [node for node in nodes if node.get("@type") == "WebSite"]
                faqs = [node for node in nodes if node.get("@type") == "FAQPage"]
                self.assertEqual(len(websites), 1)
                self.assertEqual(len(faqs), 1)
                obj = websites[0]
                self.assertEqual(obj["url"], url)
                self.assertEqual(obj["publisher"]["name"], "NextEdu")
                questions = faqs[0]["mainEntity"]
                self.assertGreaterEqual(len(questions), 3)
                for question in questions:
                    self.assertEqual(question["@type"], "Question")
                    self.assertIn(question["name"], html)
                    self.assertIn(question["acceptedAnswer"]["text"], html)
                for block in matches:
                    self.assertNotIn('"Review"', block)
                    self.assertNotIn('"LocalBusiness"', block)

    def test_business_application_pages_are_searchable_and_interlinked(self):
        pages = {
            "contact.html": ("https://care.kosodatemate.jp/contact.html", "MATE CARE", "name=\"service\" value=\"CARE\""),
            "partners.html": ("https://care.kosodatemate.jp/partners.html", "MATE CARE", "掲載条件・料金"),
            "spark/partners.html": ("https://spark.kosodatemate.jp/partners.html", "MATE SPARK", "name=\"service\" value=\"SPARK\""),
            "play-listing.html": ("https://care.kosodatemate.jp/play-listing.html", "MATE PLAY", "name=\"service\" value=\"PLAY\""),
        }
        for path, (canonical, service, marker) in pages.items():
            with self.subTest(page=path):
                html = (ROOT / path).read_text(encoding="utf-8")
                self.assertIn('<link rel="canonical" href="' + canonical + '">', html)
                self.assertEqual(html.count('rel="canonical"'), 1)
                self.assertIn('<meta name="description" content="', html)
                self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">', html)
                self.assertIn('<meta property="og:url" content="' + canonical + '">', html)
                self.assertIn('<meta property="og:site_name" content="' + service + '">', html)
                self.assertIn('<meta name="twitter:card" content="summary_large_image">', html)
                self.assertIn(marker, html)
                self.assertNotIn('http://spark.kosodatemate.jp', html)
        for path in ("contact.html", "spark/partners.html", "play-listing.html"):
            html = (ROOT / path).read_text(encoding="utf-8")
            self.assertIn("他のサービスへの掲載申請" if path == "spark/partners.html" else "MATEサービスと運営情報", html)
            self.assertIn("https://care.kosodatemate.jp/contact.html", html)
            self.assertIn("https://spark.kosodatemate.jp/partners.html", html)
            self.assertIn("https://care.kosodatemate.jp/play-listing.html", html)

    def test_spark_owner_listing_hero_paths_and_anonymous_intent(self):
        html=(ROOT/"spark/partners.html").read_text(encoding="utf-8")
        js=(ROOT/"assets/mate-listing-form-events.js").read_text(encoding="utf-8")
        from html.parser import HTMLParser
        class Links(HTMLParser):
            def __init__(self): super().__init__(); self.a=[]
            def handle_starttag(self, tag, attrs):
                if tag=="a": self.a.append(dict(attrs))
        links=Links()
        links.feed(html)
        form_links=[a for a in links.a if a.get("data-mate-listing-entry")=="form"]
        email_links=[a for a in links.a if a.get("data-mate-listing-entry")=="email"]
        self.assertEqual(len(form_links),1)
        self.assertEqual(form_links[0]["href"],"#apply")
        self.assertEqual(len(email_links),1)
        self.assertTrue(email_links[0]["href"].startswith("mailto:kosodatemate@gmail.com?subject=MATE%20SPARK"))
        self.assertIn('id="apply"',html)
        self.assertIn('id="partnerForm" data-mate-direct-listing="true"',html)
        self.assertIn('写真や料金・曜日の詳細は任意です',html)
        self.assertIn('相談メールだけで掲載・契約・課金は始まりません',html)
        self.assertIn('mate_listing_form_jump',js)
        self.assertIn('mate_listing_email_intent',js)
        self.assertIn('mate_listing_submit_attempt',js)
        self.assertIn('service: service, funnel: \'listing_application\'',js)
        self.assertNotIn('formData',js)
        self.assertNotIn('location.href',js)

    def test_shared_play_application_is_in_its_actual_host_sitemap(self):
        xml = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        self.assertIn("<loc>https://care.kosodatemate.jp/play-listing.html</loc>", xml)
        self.assertNotIn("<loc>https://play.kosodatemate.jp/play-listing.html</loc>", xml)
        # PLAY's production site is maintained in a separate, manually released
        # Firebase project; this shared form must not be mistaken for that SPA.
        self.assertNotIn("https://play.kosodatemate.jp/", xml)

    def test_sitemaps_only_include_real_public_pages(self):
        for rel, base, directory in [
            ("sitemap.xml", "https://care.kosodatemate.jp/", ROOT),
            ("spark/sitemap.xml", "https://spark.kosodatemate.jp/", ROOT / "spark"),
        ]:
            with self.subTest(path=rel):
                root = ET.fromstring((ROOT / rel).read_text(encoding="utf-8"))
                ns = {"m": "http://www.sitemaps.org/schemas/sitemap/0.9"}
                urls = [x.text for x in root.findall(".//m:loc", ns)]
                self.assertIn(base, urls)
                self.assertEqual(len(urls), len(set(urls)))
                for url in urls:
                    self.assertTrue(url.startswith(base), url)
                    relpath = url.removeprefix(base) or "index.html"
                    if "?" in relpath:
                        self.assertEqual(directory, ROOT / "spark")
                        self.assertRegex(relpath, r"^school-detail\.html\?id=mate_spark_[a-z0-9]{16}$")
                        rows = json.loads((directory / "schools.json").read_text(encoding="utf-8"))
                        ids = {r["id"] for r in rows if r.get("approved") is True and not r.get("editorial") and not r.get("demo")}
                        self.assertIn(urlsplit(url).query.removeprefix("id="), ids)
                        relpath = urlsplit(url).path.lstrip("/")
                    self.assertTrue((directory / relpath).is_file(), url)
                    self.assertNotIn("demo", url)
                    self.assertNotIn("test-", url)
        self.assertIn("guide-sitter-choice.html", (ROOT / "index.html").read_text(encoding="utf-8"))
        self.assertIn("guide-lessons-choice.html", (ROOT / "spark/index.html").read_text(encoding="utf-8"))

    def test_new_family_guides_are_published_safely(self):
        additions={
            "guide-sitter-first-visit.html":"https://care.kosodatemate.jp/",
            "guide-baby-outing-prep.html":"https://care.kosodatemate.jp/",
            "spark/guide-lesson-trial-review.html":"https://spark.kosodatemate.jp/",
            "guide-sitter-fees-check.html":"https://care.kosodatemate.jp/",
            "guide-weekend-family-event.html":"https://care.kosodatemate.jp/",
            "spark/guide-lesson-age-fit.html":"https://spark.kosodatemate.jp/",
        }
        index=(ROOT/"guides.html").read_text(encoding="utf-8")
        care_map=(ROOT/"sitemap.xml").read_text(encoding="utf-8")
        spark_map=(ROOT/"spark/sitemap.xml").read_text(encoding="utf-8")
        for rel,base in additions.items():
            with self.subTest(path=rel):
                text=(ROOT/rel).read_text(encoding="utf-8")
                url=base+rel.removeprefix("spark/")
                self.assertIn('<link rel="canonical" href="'+url+'">',text)
                self.assertIn('<meta name="robots" content="index,follow,max-image-preview:large">',text)
                self.assertIn('application/ld+json',text)
                self.assertIn('G-CHXY0DC2WP',text)
                self.assertIn("<h1>",text)
                self.assertIn("<loc>"+url+"</loc>",spark_map if rel.startswith("spark/") else care_map)
                self.assertIn(rel.removeprefix("spark/"),index)
                self.assertNotIn("架空の掲載実績",text)

    def test_internal_qa_pages_do_not_index(self):
        for name in ("direct-intake-test-20261025.html", "play-direct-intake-test-20261025.html"):
            self.assertIn('content="noindex,nofollow,noarchive"', (ROOT / name).read_text(encoding="utf-8"))

    def test_spark_googlebot_can_load_public_school_json(self):
        robots=(ROOT/"spark/robots.txt").read_text(encoding="utf-8")
        self.assertIn("Sitemap: https://spark.kosodatemate.jp/sitemap.xml",robots)
        self.assertIn("Disallow: /demo-schools.json",robots)
        self.assertIn("Allow: /schools.json",robots)
        self.assertIn("Allow: /editorial-schools.json",robots)
        self.assertNotIn("Disallow: /schools.json",robots)
        # These are published school and unapproved editorial references,
        # never the demo or non-public review data.
        official=json.loads((ROOT/"spark/schools.json").read_text(encoding="utf-8"))
        editorial=json.loads((ROOT/"spark/editorial-schools.json").read_text(encoding="utf-8"))
        self.assertTrue(isinstance(official,list))
        self.assertTrue(isinstance(editorial,list))
        self.assertTrue(all(row.get("editorial") is True and row.get("approved") is False for row in editorial))
        self.assertIn("fetch('./schools.json'",(ROOT/"spark/index.html").read_text(encoding="utf-8"))

    def test_deploy_bundles_care_sitemap(self):
        workflow = (ROOT / ".github/workflows/pages.yml").read_text(encoding="utf-8")
        # Match the required public files without locking the test to the exact
        # command text; llms.txt can be added without breaking deployment.
        self.assertIn("cp *.html data.json robots.txt sitemap.xml ", workflow)
        self.assertIn("llms.txt", workflow)
        robots=(ROOT / "robots.txt").read_text(encoding="utf-8")
        self.assertIn("Sitemap: https://care.kosodatemate.jp/sitemap.xml", robots)
        self.assertNotIn("Disallow: /\\n",robots)

if __name__ == "__main__":
    unittest.main()
