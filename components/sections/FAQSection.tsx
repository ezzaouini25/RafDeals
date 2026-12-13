import FAQItem from './FAQItem';
import { MessageSquare } from 'lucide-react';

interface FAQ {
  id: number;
  question: string;
  answer: string;
}

export default async function FAQSection() {
  const faqs: FAQ[] = [
    {
      id: 1,
      question: "What is RafDeals and how does it work?",
      answer: "RafDeals is a curated deals site that brings together offers and promotions from Impact and ClickBank. We list things like bank bonuses, cashback apps, pet food discounts, beauty deals, home essentials, and travel promos. Instead of hunting across dozens of websites, you can browse everything in one place and click straight through to the brand's site to see the offer."
    },
    {
      id: 2,
      question: "What kind of deals do you feature?",
      answer: "A bit of everything, honestly. We list bank bonuses, cashback apps, pet food discounts, beauty deals, home essentials, car offers, travel promos, and plenty of other categories. Most of our offers come from Impact and ClickBank, and the link takes you to the brand itself. If it helps you save money or earn a reward, we probably have something for it."
    },
    {
      id: 3,
      question: "How do I find the right offers on the site?",
      answer: "Start by browsing the categories that interest you most, like finance, pets, beauty, or travel. The homepage also shows recently added offers and deals. If you are looking for a specific type of deal, use the search bar or filter by region to narrow things down quickly."
    },
    {
      id: 4,
      question: "Do I have to pay to use the site?",
      answer: "No, using RafDeals is completely free. We earn a small commission from the merchant when someone uses an offer through our links, and that is what keeps the lights on. You never pay us a fee, a subscription, or a hidden cost to browse deals."
    },
    {
      id: 5,
      question: "How do I actually use a deal?",
      answer: "Click the offer you like, read the short instructions we put on the page, then complete the steps on the merchant's website. That could mean signing up, downloading an app, or making a qualifying purchase. We describe what the brand asks for, and the merchant's own terms are the ones that apply."
    },
    {
      id: 6,
      question: "How often do you add new offers?",
      answer: "From time to time, as partners publish them. Some promotions expire fast, so check the date on each page and the terms on the merchant's website."
    },
    {
      id: 7,
      question: "Are these deals available in my country?",
      answer: "Most offers are available in the US, UK, or Australia, and a few are global. We put a small label on each offer telling you which region it is for, so you know before you click. If you see an offer that is not available in your country, just skip it and check the rest of the feed."
    },
    {
      id: 8,
      question: "What happens to my personal info when I sign up?",
      answer: "You do not need an account to browse. If you click an offer, you go to the merchant's website, and the merchant handles what you enter there under its own privacy policy. What RafDeals itself collects, for example when you use a form or accept cookies, is described in our Privacy Policy and Cookie Policy."
    },
    {
      id: 9,
      question: "Some offers ask for a deposit. Is that normal?",
      answer: "Sometimes, yes, especially with banks and finance offers that require a small deposit to open an account. We try to mention it in the offer description. Check the merchant's terms for any deposit or cost before you sign up."
    },
    {
      id: 10,
      question: "Can I trust the brands you list?",
      answer: "We list offers from partner companies and state the terms we found. Where a page shows a Verified date, we checked on that date that the offer page and the stated terms were available. We cannot guarantee how a merchant acts, so read their terms and reviews before you share money or personal details."
    },
    {
      id: 11,
      question: "How do I search for a specific deal, like pet food or bank bonuses?",
      answer: "Use the search bar at the top of the site or click into the category that matches what you need, like Pets, Finance, or Beauty. Each category page shows every active offer in that section, sorted by popularity or newest first. If you still cannot find what you are looking for, check back later, since new deals are added from time to time."
    }
  ];

  return (
    <section className="bg-light-gray section-y">
      <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-start">
          
          {/* Left Column - Sticky Header */}
          <div className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 border-2 border-navy text-navy font-bold text-xs uppercase tracking-widest mb-6">
                <MessageSquare size={14} />
                Got Questions?
              </div>
              
              <h2 className="section-title text-navy mb-4">
                Frequently <br className="hidden lg:block" />
                Asked <br className="hidden lg:block" />
                Questions
              </h2>
              
              <p className="text-gray-text text-base leading-relaxed max-w-md lg:max-w-none">
                Answers about our offers and deals, how we earn money and what to check before you take part.
              </p>
              
              <div className="mt-8 w-full h-1 bg-navy hidden lg:block" />
            </div>
          </div>

          {/* Right Column - Accordions */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            {faqs.map((faq) => (
              <FAQItem key={faq.id} faq={faq} />
            ))}
          </div>

        </div>

      </div>
    </section>
  );
}