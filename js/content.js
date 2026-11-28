// ============================================================
//  LISA HAAS DESIGN & PAINT  —  SITE CONTENT
//  This is the one file to edit for words, links and galleries.
//  Keep the quotes and commas as they are; change the text between them.
// ============================================================

window.SITE = {

  // ---- Business basics --------------------------------------
  name: "Lisa Haas Design & Paint",
  aka: "aka Acanthus",
  owner: "Lisa Haas",
  area: "Monterey Peninsula, California",
  license: "CA Lic #1034190",
  phoneCell: "(831) 595-2819",
  phoneHome: "(831) 375-3776",
  fax: "(831) 375-3011",
  email: "Paintqueen@gmail.com",

  // Logo: swap in your own file at images/site/logo.jpg (or .png) when ready.
  logo: "https://lisahaasdesign.com/Lisa_Haas_Design_and_paint/Home/Home_files/lhdwe.jpg",

  // ---- Outside links ----------------------------------------
  links: {
    houzz: "http://www.houzz.com/browseReviews/paintqueenlisa/lisa-haas-design-and-paint-aka-acanthus/p/10",
    facebook: "http://www.facebook.com/pages/Paintqueen-and-Dynamite-Designs/336252486394440",
    press: "http://presspage.lisahaasdesign.com/Press_page/Press_Page.html",
  },

  // ---- Opening statement on the home page -------------------
  intro: "I am an artist and painting contractor, and the chief instigator of this wonderful team of artists, painters, and other painting contractors. Together we deliver a full line of decorative painting and regular painting services. I also provide color and design consulting. Design and color sense with 20-plus years of experience gives our team a spectacular edge on every project.",
  introNote: "Licensed, bonded and insured.",

  // Line above the gallery wall
  galleriesNote: "Everything below was created, designed, painted or otherwise achieved by Lisa and her associates. Click any gallery to see finishes, projects and art we have produced, plus decorative inspiration for your home, space or project.",

  // Photos that slowly cross-fade behind the opening statement.
  // Use "gallery/PHOTO-NAME" for a photo from the old site, or an
  // "images/..." path for one of your own files.
  heroPhotos: [
    "murals/IMG_E4994",
    "hand-painting/DSC_0042",
    "ceilings/IMG_7676 (1)",
    "glazing/DSCF0141",
    "fine-art/IMG_E6697",
    "cabinets/IMG_4054",
  ],

  // ---- Menu (top of every page) -----------------------------
  nav: [
    { label: "Home", href: "index.html" },
    { label: "Galleries", href: "index.html#galleries" },
    { label: "Services & rates", href: "services.html" },
    { label: "The team", href: "gallery.html?c=team" },
    { label: "Press", href: "http://presspage.lisahaasdesign.com/Press_page/Press_Page.html" },
    { label: "Reviews", href: "http://www.houzz.com/browseReviews/paintqueenlisa/lisa-haas-design-and-paint-aka-acanthus/p/10" },
    { label: "Contact", href: "contact.html" },
  ],

  // ---- Galleries --------------------------------------------
  // One block per gallery, shown on the home page in this order.
  //   slug  = the folder name under images/ (letters, numbers, dashes only)
  //   title = what visitors see
  //   blurb = optional short text at the top of that gallery
  //   cover = optional: which photo is the tile on the home page
  //           ("PHOTO-NAME" from the old site, or "images/...jpg").
  //           Leave it out to use the first photo.
  // To ADD a gallery: copy a block, give it a new slug and title,
  // make the folder images/<slug>/ and drop photos in.
  // To REMOVE a gallery: delete its block (the photos stay in the folder).
  categories: [
    { slug: "hand-painting",   title: "Decorative Hand Painting" },
    { slug: "murals",          title: "Murals, Realism & Kids" },
    { slug: "cabinets",        title: "Cabinets" },
    { slug: "camouflage",      title: "Camouflage" },
    { slug: "textures",        title: "Textures & Finishes" },
    { slug: "stencils",        title: "Stencils",
      blurb: "Stencils are either designed, hand drawn and cut by us, or you can choose from our available library." },
    { slug: "ceilings",        title: "Ceilings & Beams" },
    { slug: "fireplaces",      title: "Fireplaces & Oven Hoods" },
    { slug: "signage",         title: "Signage & Typography" },
    { slug: "fine-art",        title: "Fine Art" },
    { slug: "glazing",         title: "Glazing" },
    { slug: "distressed-wood", title: "Distressed Wood" },
    { slug: "doors",           title: "Doors" },
    { slug: "furniture",       title: "Furniture" },
    { slug: "metallic",        title: "Metallic" },
    { slug: "plaster",         title: "Plaster" },
    { slug: "interior",        title: "Interior" },
    { slug: "exterior",        title: "Exterior Transformations",
      blurb: "Exterior transformations: colors, finishes and looks we have achieved." },
    { slug: "graphics",        title: "Creative Art & Graphics",
      blurb: "Art in all media forms is our passion." },
    { slug: "paint-colors",    title: "Just Paint Colors",
      blurb: "While this is not quite as exciting as faux finishes, color on your walls can change your entire room. We spend many hours color consulting for painting, gathering all the surrounding information to make the perfect outcome. I am working on going back to take pictures of some fabulous finished areas and to add new ones. Bear with me." },

    // The team is a gallery too, but it is reached from the menu
    // rather than the home-page wall (hidden: true).
    { slug: "team",            title: "The Usual Team", hidden: true,
      blurb: "We work with several Monterey Peninsula independent artists, painting contractors, and great people that we love. We appreciate their attention to detail and beautiful work. We are happy to work with your own decorators, consultants and painters, but we enjoy recommending some of our favorites." },
  ],

  // ---- Services & rates page --------------------------------
  services: {
    heading: "What we do",
    lead: "We provide all painting and artistic services: decorative painting, regular painting, color consulting, custom finishes, artwork and event decor. We also consult on color and design through construction, and design logos and graphics. Ask us about every area of your project.",
    items: [
      "Full-service painting and finishing of walls, cabinets, furniture and more",
      "Perfection in color consulting",
      "Faux, rustic and modern treatments, custom or replicated",
      "Custom art, murals and signage: on the wall, fixed or moveable",
      "Hand-drawn and hand-cut stencils, and their application",
      "Broad-spectrum design consulting: finishing in all phases of construction and renovation, colors and sheens, wood stains, overall decor, furniture placement, tile design and more",
      "Event support: signage, atmosphere, decorations, woman-power",
      "Help with exterior elements: doors, windows, stone, pavers, fencing, roofing",
      "Help with interior elements: hardware, electrical, tile and stone, countertops, floors",
      "Personal shopping, decision making, and general two cents",
    ],
    ratesHeading: "Rates and terms",
    rates: [
      { label: "Consulting", value: "$75 per hour", note: "Depending on the size of the project, sample and gathering time is negotiable." },
      { label: "Artwork and faux finishes", value: "$40 to $75 per hour" },
      { label: "Regular painting and prep", value: "$35 to $45 per hour", note: "We connect you with our fantastic painters, depending on our trusted available subcontractors." },
    ],
    terms: [
      "Cost of materials is added to the bill.",
      "Samples are billed at the rates above. If I have colors on hand there is no charge for materials; labor rates apply.",
      "All verbal or written contracts are billed upon completion or every two weeks, whichever comes first. Payment is due upon receipt.",
    ],
  },

  // ---- Contact page -----------------------------------------
  contactNote: "As you can tell from my extensive portfolio, I have been doing this for many years. I am happy to say that the team of subcontractors and artists I work with have developed an articulate sense for my vision over the years, and I love working with them. True professionals all around. Availability varies.",
};
