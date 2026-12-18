export interface ProjectTemplate {
  key: string;
  label: string;
  description: string;
  sections: { title: string; prompt: string }[];
  placeholder?: boolean;
}

const milestones = {
  title: "Milestones",
  prompt: "List the key milestones with target dates and who owns each.",
};
const overview = {
  title: "Overview",
  prompt: "Who is the client, what problem does this solve, and what does done look like?",
};

export const TEMPLATES: ProjectTemplate[] = [
  {
    key: "hr",
    label: "HR system",
    description: "Employees, leave, payroll and claims",
    sections: [
      overview,
      { title: "Modules", prompt: "Employees, leave, payroll, claims: which are in scope and what each must do." },
      { title: "User roles", prompt: "Admin, HR, manager, employee: what each can see and do." },
      { title: "Data and privacy", prompt: "Personal data held, retention rules, and local regulations (e.g. PDPA)." },
      { title: "Integrations", prompt: "Payroll, banking, accounting or attendance systems to connect." },
      milestones,
    ],
  },
  {
    key: "website",
    label: "Website",
    description: "Marketing or company website",
    sections: [
      overview,
      { title: "Sitemap", prompt: "List every page and how they link." },
      { title: "Page content", prompt: "Copy, images and calls to action per page, and who supplies them." },
      { title: "Design brief", prompt: "Brand colours, fonts, reference sites, tone." },
      { title: "SEO", prompt: "Target keywords, meta descriptions, analytics." },
      { title: "Hosting and domain", prompt: "Where it is hosted, domain owner, DNS, email." },
      milestones,
    ],
  },
  {
    key: "pos",
    label: "POS",
    description: "Point of sale for retail or F&B",
    sections: [
      overview,
      { title: "Outlets and hardware", prompt: "Number of outlets, terminals, printers, scanners, cash drawers." },
      { title: "Product and pricing setup", prompt: "Categories, variants, modifiers, taxes, discounts." },
      { title: "Payments", prompt: "Cash, card, e-wallets, QR payments and the providers used." },
      { title: "Inventory sync", prompt: "How stock is tracked and synced across outlets." },
      { title: "Reports", prompt: "Daily sales, shift closing, top items, exports." },
      milestones,
    ],
  },
  {
    key: "booking",
    label: "Booking system",
    description: "Appointments, rooms or tickets",
    sections: [
      overview,
      { title: "Bookable resources", prompt: "What can be booked: staff, rooms, courts, seats." },
      { title: "Booking rules", prompt: "Slots, durations, buffers, cancellations, no-shows." },
      { title: "Payments and deposits", prompt: "Full payment, deposit or pay on arrival; refund rules." },
      { title: "Notifications", prompt: "Email, SMS or WhatsApp confirmations and reminders." },
      { title: "Calendar sync", prompt: "Google or Outlook calendar sync needs." },
      milestones,
    ],
  },
  {
    key: "mobile",
    label: "Mobile app",
    description: "iOS and Android app",
    placeholder: true,
    sections: [
      overview,
      { title: "Screens and flows", prompt: "Main screens and the user flows between them." },
      { title: "Platforms", prompt: "iOS, Android, minimum OS versions, native or cross-platform." },
      { title: "Push notifications", prompt: "What triggers a notification and to whom." },
      { title: "App store release", prompt: "Developer accounts, listing content, review timeline." },
      milestones,
    ],
  },
  {
    key: "ecommerce",
    label: "E-commerce",
    description: "Online store",
    placeholder: true,
    sections: [
      overview,
      { title: "Catalogue", prompt: "Products, variants, categories, import source." },
      { title: "Checkout and payments", prompt: "Payment gateways, guest checkout, taxes." },
      { title: "Shipping", prompt: "Couriers, rates, zones, tracking." },
      { title: "Promotions", prompt: "Vouchers, bundles, flash sales." },
      milestones,
    ],
  },
  {
    key: "crm",
    label: "CRM",
    description: "Sales pipeline and contacts",
    placeholder: true,
    sections: [
      overview,
      { title: "Pipeline stages", prompt: "Stages a deal moves through and what moves it." },
      { title: "Contacts and companies", prompt: "Fields to track and where data comes from." },
      { title: "Automations", prompt: "Follow-ups, assignments, reminders." },
      { title: "Reports", prompt: "Pipeline value, conversion, team performance." },
      milestones,
    ],
  },
  {
    key: "inventory",
    label: "Inventory",
    description: "Stock and warehouse management",
    placeholder: true,
    sections: [
      overview,
      { title: "Warehouses", prompt: "Locations, bins, transfers." },
      { title: "Stock movements", prompt: "Receiving, picking, adjustments, stock takes." },
      { title: "Purchasing", prompt: "Suppliers, purchase orders, reorder points." },
      { title: "Reports", prompt: "Stock levels, valuation, movement history." },
      milestones,
    ],
  },
  {
    key: "lms",
    label: "LMS / e-learning",
    description: "Courses and learners",
    placeholder: true,
    sections: [
      overview,
      { title: "Course structure", prompt: "Courses, modules, lessons, content types." },
      { title: "Learners and roles", prompt: "Learners, instructors, admins and what each can do." },
      { title: "Assessments", prompt: "Quizzes, assignments, grading." },
      { title: "Certificates", prompt: "Completion rules and certificate design." },
      milestones,
    ],
  },
  {
    key: "api",
    label: "Custom API / integration",
    description: "Connect systems together",
    placeholder: true,
    sections: [
      overview,
      { title: "Systems involved", prompt: "Each system, its owner and its API docs." },
      { title: "Endpoints", prompt: "Endpoints to build or consume, with request and response shapes." },
      { title: "Auth and security", prompt: "API keys, OAuth, IP allow-lists, secrets handling." },
      { title: "Error handling", prompt: "Retries, logging, alerting, reconciliation." },
      milestones,
    ],
  },
  {
    key: "blank",
    label: "Blank",
    description: "Start from scratch",
    sections: [overview],
  },
];

export function getTemplate(key: string): ProjectTemplate {
  return TEMPLATES.find((t) => t.key === key) ?? TEMPLATES[TEMPLATES.length - 1];
}
