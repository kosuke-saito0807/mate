"""Guard the first-real-partner conversion funnel without promising unverified outcomes."""
import json
import re
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
HUB="https://care.kosodatemate.jp/business.html"
TARGETS={
    "CARE":"https://care.kosodatemate.jp/contact.html",
    "SPARK":"https://spark.kosodatemate.jp/partners.html",
    "PLAY":"https://care.kosodatemate.jp/play-listing.html",
}
class BusinessAcquisitionTests(unittest.TestCase):
    def test_spark_homepage_business_comparison_and_guide_are_discoverable(self):
        home=(ROOT/"spark/index.html").read_text(encoding="utf-8")
        self.assertIn('data-mate-cta="business-overview" href="'+HUB+'"',home)
        self.assertIn('data-mate-cta="listing" href="partners.html"',home)
        self.assertIn("担当者の権限と掲載情報を確認し、承諾後に公開します",home)
        self.assertIn("'mate_business_overview_click'",home)
        self.assertIn("'mate_listing_click'",home)
        self.assertIn('href="guide-lesson-total-cost.html">習い事の年間総費用の比べ方',home)
        self.assertNotIn("gtag('event','purchase'",home)

    def test_care_homepage_business_comparison_is_discoverable(self):
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="business.html" data-mate-cta="business-overview"', home)
        self.assertIn('data-mate-cta="listing" href="contact.html"', home)
        self.assertIn("'mate_business_overview_click'", home)
        self.assertIn("'mate_listing_click'", home)
        self.assertIn("申請後、担当者の権限と掲載情報を確認してから公開", home)
        # Info-page clicks are not applications, approvals, or paid conversions.
        self.assertNotIn("gtag('event','purchase'", home)

    def test_hub_crawlable_and_trustworthy(self):
        html=(ROOT/"business.html").read_text(encoding="utf-8")
        self.assertIn('<link rel="canonical" href="'+HUB+'">',html)
        self.assertIn('name="robots" content="index,follow,max-image-preview:large"',html)
        self.assertIn('meta name="description"',html)
        self.assertIn('会員登録不要',html)
        self.assertIn('写真なしでも申請可能',html)
        self.assertIn('申請のみで公開・契約・課金は行いません',html)
        self.assertNotIn('必ず集客',html)
        self.assertNotIn('問い合わせ保証',html)
        schemas=re.findall(r'<script type="application/ld\+json">(.*?)</script>',html,re.S)
        self.assertEqual(len(schemas),1)
        obj=json.loads(schemas[0])
        self.assertEqual(obj["url"],HUB)
        self.assertEqual(obj["@type"],"WebPage")
        questions=obj.get("mainEntity",[])
        self.assertEqual(len(questions),4)
        for qa in questions:
            self.assertEqual(qa["@type"],"Question")
            self.assertIn(qa["name"],html)
            self.assertIn(qa["acceptedAnswer"]["text"],html)
        self.assertIn('data-business-contact="true"',html)
        self.assertIn("mate_business_contact_click",html)
        for service,link in TARGETS.items():
            self.assertIn('data-business-cta="'+service+'" href="'+link+'"',html)
        self.assertIn("mate_business_cta_click",html)
        # Optional paid-plan interest is not an order, contract, or revenue.
        self.assertIn('data-business-paid-interest="true"', html)
        self.assertIn('mailto:kosodatemate@gmail.com?subject=MATE%20optional%20partner%20plan%20inquiry', html)
        self.assertIn('mate_business_paid_interest_click', html)
        self.assertIn("有料プランの提供内容・金額・開始日は現在未確定", html)
        self.assertIn("無料掲載の審査・表示順位・受付可否には影響しません", html)
        self.assertIn("申込み・契約・支払いは成立しません", html)
        self.assertNotIn("gtag('event','purchase'",html)
        self.assertNotIn('mailto:kosuke.saito0807',html)

    def test_direct_application_precedes_preview_and_optional_support_is_accessible(self):
        html=(ROOT/"business.html").read_text(encoding="utf-8")
        self.assertIn('href="#apply"',html)
        self.assertIn('href="#optional-partner-title"',html)
        self.assertLess(html.index('id="apply"'),html.index('aria-labelledby="listing-preview-title"'))
        for service in TARGETS:
            self.assertEqual(html.count('data-business-cta="'+service+'"'),1)
        self.assertIn('申込み・契約・支払いは成立しません',html)

    def test_application_preparation_and_optional_support_are_clear(self):
        html=(ROOT/"business.html").read_text(encoding="utf-8")
        self.assertLess(html.index('id="apply"'),html.index('id="application-ready-title"'))
        self.assertLess(html.index('id="application-ready-title"'),html.index('id="listing-preview-title"'))
        self.assertIn("無料掲載の申請前に準備するもの",html)
        self.assertIn("写真なしでも申請できます",html)
        self.assertIn("個人情報や顧客名簿は不要です",html)
        self.assertIn("有料プランの提供内容・金額・開始日は現在未確定",html)
        self.assertIn("page_location:location.origin+location.pathname",html)
        self.assertIn("allow_google_signals:false,allow_ad_personalization_signals:false",html)
        for service in TARGETS:
            self.assertEqual(html.count('data-business-cta="'+service+'"'),1)

    def test_sitemap_and_internal_entrances(self):
        sitemap=(ROOT/"sitemap.xml").read_text(encoding="utf-8")
        root=ET.fromstring(sitemap)
        urls=[x.text for x in root.findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
        self.assertEqual(urls.count(HUB),1)
        for page in ["index.html","contact.html","partners.html","play-listing.html"]:
            self.assertIn('business.html',(ROOT/page).read_text(encoding="utf-8"),page)
        for page in ["spark/index.html","spark/partners.html"]:
            self.assertIn(HUB,(ROOT/page).read_text(encoding="utf-8"),page)

    def test_listing_block_diagnostics_are_anonymous_and_do_not_claim_success(self):
        for path in ["assets/mate-direct-intake.js","spark/assets/mate-direct-intake.js"]:
            with self.subTest(path=path):
                js=(ROOT/path).read_text(encoding="utf-8")
                self.assertEqual(js.count('"mate_listing_submit_blocked"'),1)
                for reason in ["photo","public_info","captcha_expired","captcha_missing"]:
                    self.assertIn('noteBlock("'+reason+'")',js)
                self.assertIn("blockReasons[reason]=true",js)
                payload=re.search(r'gtag\("event","mate_listing_submit_blocked",\{(.*?)\}\);',js,re.S)
                self.assertIsNotNone(payload)
                expected='service:/^(CARE|SPARK|PLAY)$/.test(service||"")?service:"OTHER",reason:reason'
                self.assertEqual(re.sub(r'\s+','',payload.group(1)),expected)
                self.assertIn('HTMLFormElement.prototype.submit.call(form)',js)
                self.assertNotIn('"generate_lead"',js)
                self.assertNotIn('"purchase"',js)

    def test_real_application_forms_stay_direct_and_enabled(self):
        for page,service in [
            ("contact.html","CARE"),("spark/partners.html","SPARK"),
            ("play-listing.html","PLAY")
        ]:
            with self.subTest(page=page):
                html=(ROOT/page).read_text(encoding="utf-8")
                self.assertIn('data-mate-direct-listing="true"',html)
                self.assertIn('name="service" value="'+service+'"',html)
                self.assertIn('mate-direct-intake.js',html)
                self.assertIn('type="submit"',html)

if __name__=="__main__":unittest.main()
