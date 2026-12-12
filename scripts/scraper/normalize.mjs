const INDIA_HINTS = [
  'india', ' in)', ', in', '(in)',
  'bengaluru', 'bangalore', 'hyderabad', 'mumbai', 'pune', 'chennai',
  'gurugram', 'gurgaon', 'noida', 'delhi', 'kolkata', 'ahmedabad',
  'kochi', 'coimbatore', 'jaipur', 'vadodara', 'indore', 'chandigarh',
  'thiruvananthapuram', 'nagpur', 'visakhapatnam',
];

export function isIndiaJob(job) {
  if (job.countryHint) {
    const c = job.countryHint.toUpperCase();
    if (c === 'IN' || c === 'IND' || c === 'INDIA') return true;
    if (c.length <= 4) return false; // a confident non-India country code
  }
  const loc = (job.location || '').toLowerCase();
  return INDIA_HINTS.some((hint) => loc.includes(hint));
}

// --- Tech-role filter -------------------------------------------------------
// HireStack lists tech roles only (software, data, cloud, security, QA, IT,
// hardware/chip design, tech product/design). Large employers (Amazon, the
// Big-4, Bosch ...) also post sales, HR, finance, operations and factory
// roles; those are dropped before anything is stored.
//
// Decided from the title, in this order (whole words, case-insensitive):
//   1. A non-software engineering discipline ("Mechanical Engineer") with
//      no software term                                       -> not tech
//   2. A strong tech word ("engineer", "developer") or a tech
//      skill ("Java", "AWS", "SAP")                           -> tech
//   3. A non-tech function ("Recruiter", "Sales", "Audit")    -> not tech
//      (so "Technical Recruiter" and "IT Sales" are not tech)
//   4. A weak tech word ("technical", "data", "IT", "product
//      manager", "UX")                                        -> tech
//   5. Otherwise: tech if the department sounds like tech.

// Rule 2: words that make a title a tech role on their own.
const STRONG_TECH = [
  'engineer', 'engineers', 'engineering', 'developer', 'developers', 'development engineer', 'programmer',
  'architect', 'sde', 'sdet', 'swe', 'sre', 'devops', 'devsecops', 'mlops', 'dataops',
  'software engineering', 'software development', 'firmware', 'embedded', 'full stack', 'fullstack',
  'frontend', 'front end', 'backend', 'back end', 'data scientist', 'research scientist',
  'applied scientist', 'machine learning', 'deep learning', 'computer vision', 'nlp', 'llm', 'genai',
  'gen ai', 'dba', 'database administrator', 'system administrator', 'systems administrator', 'sysadmin',
  'qa', 'tester', 'test automation', 'automation test', 'asic', 'fpga', 'vlsi', 'rtl', 'design verification',
  'physical design', 'post-silicon', 'pre-silicon', 'silicon', 'cybersecurity', 'cyber security',
  'penetration', 'pentest', 'soc analyst', 'data analyst', 'data analytics', 'bi developer',
  'business intelligence', 'etl', 'big data', 'servicenow', 'mainframe', 'cobol',
  // Product / program roles at tech companies.
  'product manager', 'product management', 'product owner', 'technical program manager', 'tpm',
  // Chip design (AMD, Intel, NVIDIA ...).
  'dft', 'atpg', 'dv', 'pd', 'pnr', 'sta', 'soc', 'ip design', 'floorplan', 'floorplanning', 'fullchip',
  'full chip', 'layout', 'emulation', 'micro-architecture', 'microarchitecture', 'compiler', 'cpu',
  'gpu', 'rdl', 'timing', 'synthesis', 'eda',
  // Infrastructure / IT administration.
  'it operations', 'it support', 'it infrastructure', 'system admin', 'systems admin', 'linux admin', 'network admin', 'active directory', 'openshift',
  'red hat', 'redhat', 'aix', 'vmware', 'windows server', 'citrix', 'techno functional',
  'privileged access', 'cyberark', 'opentext', 'protegrity', 'hsm', 'siem', 'splunk',
];
// Rule 2: skills / platforms in a title ("Senior Associate - Java").
// These are regex fragments (already escaped).
const TECH_SKILL = [
  'java', 'python', 'javascript', 'typescript', 'golang', 'rust', 'scala', 'kotlin', 'swift',
  'c\\+\\+(?:\\d+(?:/\\d+)*)?', 'c#', '\\.net', 'dotnet', 'node', 'nodejs', 'node\\.js', 'react', 'reactjs', 'react\\.js',
  'angular', 'vue', 'next\\.js', 'spring', 'spring boot', 'django', 'flask', 'php', 'ruby', 'rails',
  'android', 'ios', 'flutter', 'sql', 'nosql', 'mongodb', 'postgres', 'postgresql', 'mysql',
  'snowflake', 'databricks', 'spark', 'pyspark', 'hadoop', 'kafka', 'airflow', 'tableau', 'power bi',
  'powerbi', 'looker', 'aws', 'azure', 'gcp', 'kubernetes', 'k8s', 'docker', 'terraform', 'ansible',
  'jenkins', 'linux', 'unix', 'selenium', 'cypress', 'appium', 'microservices', 'mern', 'mean stack',
  'sap', 'abap', 's/4hana', 'fico', 'pega', 'appian', 'mulesoft', 'informatica', 'guidewire',
  'dynamics 365', 'sharepoint', 'tosca', 'blockchain', 'iot', 'rpa', 'uipath', 'salesforce',
  'oracle', 'oracle fusion', 'workday', 'cuda', 'ibp', 'database', 'd365', 'outsystems', 'knime',
  'service now', 'end user computing', 'sw',
];
// Rule 1: engineering disciplines that aren't software/IT.
const NON_SOFTWARE_ENGINEERING = [
  'mechanical', 'civil', 'chemical', 'structural', 'manufacturing', 'production', 'process engineer',
  'industrial', 'piping', 'hvac', 'mep', 'plumbing', 'construction', 'site engineer', 'quality engineer',
  'supplier quality', 'maintenance', 'plant', 'tooling', 'welding', 'metallurgy', 'electrical engineer',
  'electrical design', 'power systems', 'facilities', 'field service', 'service engineer',
  'commissioning', 'installation', 'mining', 'petroleum', 'textile', 'agricultural', 'biomedical',
  'safety engineer', 'ehs', 'hse', 'packaging', 'sales engineer', 'application engineer - sales',
  // Automotive / industrial (Bosch, Continental ...).
  'purchasing', 'procurement', 'planner', 'planning engineer', 'material planning', 'supplier', 'hydraulic',
  'hydraulics', 'powertrain', 'calibration', 'brake', 'brakes', 'braking', 'chassis', 'motorcycle', '2wp',
  'vehicle', 'electronics manufacturing', 'shift operation', 'front line manager', 'flm',
];
// Rule 1 exception: software terms that keep such a title tech
// ("Embedded Software Engineer - Automotive", "Manufacturing Data Engineer").
const SOFTWARE_OVERRIDE = [
  'software', 'firmware', 'embedded', 'developer', 'data', 'cloud', 'devops', 'sre', 'web', 'mobile',
  'it', 'cyber', 'security', 'ai', 'ml', 'machine learning', 'autosar', 'adas', 'automation', 'digital',
  'sw', 'bsw', 'asw', 'algorithm', 'algorithms',
];
// Rule 3: business functions that aren't tech roles.
const NON_TECH_FUNCTION = [
  'sales', 'account executive', 'account manager', 'account director', 'business development', 'bdm', 'bde',
  'presales', 'pre-sales', 'marketing', 'brand', 'communications', 'public relations', 'content writer',
  'copywriter', 'social media', 'seo', 'recruiter', 'recruiting', 'recruitment', 'talent acquisition',
  'sourcer', 'hr', 'human resources', 'people partner', 'hrbp', 'payroll', 'compensation', 'benefits',
  'learning and development', 'finance', 'financial', 'accountant', 'accounting', 'accounts payable',
  'accounts receivable', 'audit', 'auditor', 'tax', 'treasury', 'controller', 'fp&a', 'credit',
  'collections', 'underwriter', 'underwriting', 'actuarial', 'legal', 'counsel', 'lawyer', 'paralegal',
  'compliance', 'company secretary', 'procurement', 'purchase', 'purchasing', 'sourcing', 'buyer',
  'supply chain', 'warehouse', 'logistics', 'fulfillment', 'fulfilment', 'delivery associate', 'driver',
  'fleet', 'operations associate', 'operations executive', 'operations manager', 'operations specialist',
  'customer service', 'customer support', 'customer success', 'customer experience', 'call center',
  'contact center', 'telecaller', 'receptionist', 'administrative', 'executive assistant', 'office manager',
  'front office', 'housekeeping', 'investigator', 'investigation', 'investigations', 'risk analyst', 'fraud', 'kyc', 'aml',
  'claims', 'transcription', 'translator', 'linguist', 'annotator', 'content moderator', 'retail', 'cashier',
  'merchandiser', 'merchandising', 'category manager', 'vendor manager', 'instructor', 'teacher', 'nurse',
  'doctor', 'pharmacist', 'chef', 'technician', 'operator', 'assembler', 'fitter', 'machinist',
  'apprentice', 'graphic designer', 'interior', 'real estate', 'workplace', 'valuation', 'assurance',
  'transaction services', 'deal advisory', 'mergers', 'm&a', 'esg', 'sustainability',
];
// Rule 4: tech words that don't outrank a non-tech function.
const WEAK_TECH = [
  'software', 'technical', 'technology', 'tech', 'technologist', 'it', 'information technology', 'data',
  'analytics', 'ai', 'ml', 'artificial intelligence', 'cloud', 'infrastructure', 'platform', 'network',
  'networking', 'security', 'cyber', 'iam', 'identity', 'vulnerability', 'systems', 'administrator',
  'application', 'applications', 'solution', 'solutions', 'integration', 'api', 'digital', 'web', 'mobile',
  'automation', 'test', 'testing', 'quality assurance', 'verification', 'validation', 'hardware',
  'semiconductor', 'scrum', 'agile', 'ux', 'ui', 'product designer', 'interaction designer',
  'ux designer', 'ui designer', 'erp', 'crm', 'helpdesk', 'help desk', 'desktop support', 'service desk',
  'noc', 'scientist', 'research', 'bi', 'mis', 'product', 'visual designer', 'admin', 'infra',
  'implementation', 'configurator', 'sme', 'program manager', 'technical program',
];
// Rule 5: departments that make a generic title tech.
const TECH_DEPARTMENT = [
  'engineering', 'technology', 'tech', 'it', 'information technology', 'software', 'r&d', 'research',
  'data', 'analytics', 'product', 'design', 'security', 'infrastructure', 'platform', 'cloud', 'digital',
  'sde', 'swe', 'development', 'ai', 'ml', 'machine learning', 'technical', 'support engineering',
];

const escapeTerms = (terms) => terms.map((t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
// Whole-word match; a space in a term also matches "-" or "_".
const wordRegex = (fragments) =>
  new RegExp(`(?:^|[^a-z0-9])(?:${fragments.map((t) => t.replace(/ /g, '[\\s_-]+')).join('|')})(?:$|[^a-z0-9])`);
const STRONG_TECH_RE = wordRegex(escapeTerms(STRONG_TECH));
const TECH_SKILL_RE = wordRegex(TECH_SKILL);
const NON_SOFTWARE_ENGINEERING_RE = wordRegex(escapeTerms(NON_SOFTWARE_ENGINEERING));
const SOFTWARE_OVERRIDE_RE = wordRegex(escapeTerms(SOFTWARE_OVERRIDE));
const NON_TECH_FUNCTION_RE = wordRegex(escapeTerms(NON_TECH_FUNCTION));
const WEAK_TECH_RE = wordRegex(escapeTerms(WEAK_TECH));
const TECH_DEPARTMENT_RE = wordRegex(escapeTerms(TECH_DEPARTMENT));

// Titles often glue words with "_" ("IN_Sr Associate_MERN"); treat it as a space.
const cleanText = (text) => ` ${(text || '').toLowerCase().replace(/_/g, ' ')} `;

/**
 * Whether a job is a tech role (see the rules above). `defaultTech` is for
 * IT-services companies (companies.json "itServices": true), whose generic
 * titles ("Senior Analyst", "Campus-Beginner") are nearly always tech: for
 * them rule 5 is "tech unless a non-tech function word matched".
 */
export function isTechJob(job, { defaultTech = false } = {}) {
  const title = cleanText(job.title);
  if (!title.trim()) return false;
  const softwareTerm = SOFTWARE_OVERRIDE_RE.test(title) || TECH_SKILL_RE.test(title);
  if (NON_SOFTWARE_ENGINEERING_RE.test(title) && !softwareTerm) return false;
  if (STRONG_TECH_RE.test(title) || TECH_SKILL_RE.test(title)) return true;
  if (NON_TECH_FUNCTION_RE.test(title)) return false;
  if (WEAK_TECH_RE.test(title)) return true;
  return defaultTech || TECH_DEPARTMENT_RE.test(cleanText(job.department));
}

export function inferJobType(title) {
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'Internship';
  if (/\bcontract(or)?\b|\btemporary\b|\bc2c\b/.test(t)) return 'Contract';
  return 'Full-time';
}

export function inferExperienceLevel(title) {
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b|\bgraduate\b|\bnew grad\b|\bentry.level\b|\btrainee\b/.test(t)) return 'Entry';
  if (/\bprincipal\b|\bstaff\b|\blead\b|\bdirector\b|\bhead of\b|\bvp\b|\bvice president\b/.test(t)) return 'Lead';
  if (/\bsenior\b|\bsr\.?\b|\biii\b/.test(t)) return 'Senior';
  return 'Mid';
}

function cleanLocationString(raw) {
  return (raw || '').replace(/\s*,\s*/g, ', ').trim();
}

export function normalizeJob(company, raw) {
  const location = cleanLocationString(raw.location) || 'India';
  return {
    id: `${company.id}-${raw.externalId}`,
    title: raw.title,
    company_id: company.id,
    location,
    job_type: inferJobType(raw.title),
    experience_level: inferExperienceLevel(raw.title),
    description: raw.description || `${raw.title} at ${company.name}. Visit the official listing for full details.`,
    responsibilities: raw.responsibilities || [],
    requirements: raw.requirements || [],
    qualifications: raw.qualifications || [],
    salary_range: null,
    application_url: raw.applicationUrl,
    source_url: raw.applicationUrl,
    // Unknown stays null - defaulting to today would make every undated job
    // look freshly posted again on each scrape run.
    posted_date: raw.postedDate || null,
    is_active: true,
    department: raw.department,
    is_remote: !!raw.isRemote,
  };
}
