export const createBlock = (type: string) => {
  const base = { id: Date.now().toString(), type };

  switch (type) {
    case 'heading': return { ...base, text: "" };
    case 'paragraph': return { ...base, text: "" };
    case 'image': return { ...base, images: [], columns: 1 };
    case 'gallery': return { ...base, images: [] };
    case 'carousel': return { ...base, title: "", description: "", items: [] };
    case 'faq': return { ...base, title: "", description: "", items: [] };
    case 'rsvpForm': return { ...base, title: "", description: "", rsvpDeadline: "" };
    case 'countdown': return { ...base, date: "" };
    case 'ceremonyReception': return {
      ...base,
      ceremony: { name: "", time: "", address: "", image: "", mapUrl: "" },
      reception: { name: "", time: "", address: "", image: "", mapUrl: "" }
    };
    case 'ourStory': return {
      ...base,
      storyTitle: "Our Love Story",
      narrative: "How custom path met... It was a lovely evening in...",
      coupleImage: "",
      alignment: "center"
    };
    case 'video': return {
      ...base,
      title: "Save-the-Date Video",
      videoUrl: "",
      description: "Sharing our cherishable memories and anticipation."
    };
    case 'timeline': return {
      ...base,
      title: "Wedding Day Timeline",
      description: "A quick schedule guide of our wonderful moments.",
      items: [
        { time: "1:30 PM", label: "Preparation & Gown-up", details: "Bridal and groom suites" },
        { time: "3:30 PM", label: "Solemn Ceremony", details: "Main Ceremony venue gate starts" },
        { time: "5:30 PM", label: "Cocktail Hours & Socials", details: "Garden foyer refreshments" },
        { time: "6:30 PM", label: "Grand Reception Dinner", details: "Main ballroom entrances" }
      ]
    };
    case 'giftRegistry': return {
      ...base,
      title: "Monetary Registry / Cash Gift",
      description: "Should you wish to bless us with a monetary gift, we have listed our payment details in modern portals below. Your warmth and generosity mean the world to us.",
      methods: [
        { type: "gcash", name: "GCash", accountName: "", accountNumber: "", qrImage: "" },
        { type: "bank", name: "Bank Transfer", bankName: "BDO", accountName: "", accountNumber: "", qrImage: "" }
      ]
    };
    case 'physicalGiftRegistry': return {
      ...base,
      title: "Gift Registry",
      description: "Your love and presence on our wedding day are the greatest gifts we could receive. Should you wish to bless us with a physical gift, we have curated a registry of items we would love to have in our home.",
      items: [
        { id: "fg-1", name: "Dyson V12 Vacuum", description: "Ultra-light force cordless vacuum cleaner for our sweet home.", image: "", quantity: 1, priority: "High", link: "" },
        { id: "fg-2", name: "De'Longhi Espresso Coffee Machine", description: "To start our mornings with perfect warm coffee brews.", image: "", quantity: 1, priority: "High", link: "" },
        { id: "fg-3", name: "Le Creuset Dutch Oven (24cm)", description: "For slow cooking cozy dinners in our kitchen.", image: "", quantity: 1, priority: "Medium", link: "" }
      ]
    };
    case 'weddingHashtag': return {
      ...base,
      hashtag: "#JaneAndJohn2026",
      subtext: "Share your beautiful snaps and videos using our official wedding hashtag!"
    };
    case 'travelGuide': return {
      ...base,
      title: "Travel & Hotels Accommodations",
      description: "Here are some of our recommended places and staying hotels for out-of-town loved ones.",
      items: [
        { type: "hotel", name: "Grand Sunset Resort Hotel", description: "Located right next to the reception park. Special guest wedding discount rates are available.", link: "https://example.com" },
        { type: "attraction", name: "Heritage Cathedral Park", description: "A beautifully conserved 1800s monument and perfect museum walkway.", link: "" }
      ]
    };
    case 'contactInfo': return {
      ...base,
      title: "Contact Details & Assistance",
      subtitle: "For any emergency inquiries, RSVP changes or coordinates help, connect with our crew:",
      items: [
        { name: "Samanth Cruz", role: "Maid of Honor", phone: "+63 917 123 4567" },
        { name: "Clemente Events", role: "Ceremony Head Coordinator", phone: "+63 918 987 6543" }
      ]
    };
    case 'announcements': return {
      ...base,
      title: "Announcements & Live Updates",
      description: "Stay tuned for the latest scheduling guidelines and notices of our special day.",
      items: [
        { date: "Announcement Day", text: "Assembly and shuttle pick-up starts at 1:00 PM from the main resort foyer!" }
      ]
    };
    case 'transportation': return {
      ...base,
      title: "Transportation & Parking Guide",
      parkingInfo: "Complimentary valet and open private parking are available on the left wing of the main ballroom garden.",
      shuttleInfo: "Shuttle trips back and forth from the chapel to Grand Sunset Resort will run from 4:30 PM to 6:00 PM."
    };
    case 'customMonogram': return {
      ...base,
      initials: "J & J",
      date: "June 16, 2026",
      animationStyle: "pulse-slow"
    };
    default:
      return base;
  }
};
