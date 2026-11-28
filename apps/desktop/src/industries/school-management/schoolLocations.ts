// Location options used by the School Management setup package.
export const schoolCountries = ['Ghana', 'Nigeria', 'Togo', "Côte d’Ivoire"] as const;

export const schoolLocations: Record<string, Record<string, string[]>> = {
  Ghana: {
    'Greater Accra': ['Accra Metropolitan', 'Ga East', 'Ga North', 'Ga South', 'Ga West', 'La Nkwantanang Madina'],
    Ashanti: ['Kumasi Metropolitan', 'Asokwa', 'Ejisu', 'Kwadaso'],
    'Eastern Region': ['New Juaben South', 'Akuapem North', 'Kwahu East'],
    'Western Region': ['Sekondi-Takoradi Metropolitan', 'Ahanta West', 'Tarkwa-Nsuaem'],
  },
  Nigeria: {
    'Federal Capital Territory': ['Abuja Municipal', 'Bwari', 'Gwagwalada'],
    Lagos: ['Ikeja', 'Lagos Island', 'Alimosho'],
    Rivers: ['Port Harcourt', 'Obio-Akpor', 'Ikwerre'],
  },
  Togo: {
    Maritime: ['Golfe', 'Agoè-Nyivé', 'Lacs'],
    Plateaux: ['Kloto', 'Ogou', 'Atakpamé'],
  },
  "Côte d’Ivoire": {
    Abidjan: ['Cocody', 'Yopougon', 'Marcory'],
    Lagunes: ['Dabou', 'Grand-Bassam', 'Sikensi'],
  },
};

export const schoolTypes = [
  ['CRECHE_AND_NURSERY', 'Creche and Nursery'],
  ['PRIMARY_SCHOOL', 'Primary School'],
  ['JUNIOR_HIGH_SCHOOL', 'Junior High School'],
  ['SENIOR_HIGH_SCHOOL', 'Senior High School'],
  ['BASIC_SCHOOL', 'Basic School'],
  ['MIXED_SCHOOL', 'Mixed School'],
] as const;

export const schoolLevels = [
  ['CRECHE', 'Creche'],
  ['NURSERY', 'Nursery'],
  ['KINDERGARTEN', 'Kindergarten'],
  ['PRIMARY', 'Primary'],
  ['JUNIOR_HIGH', 'Junior High School'],
  ['SENIOR_HIGH', 'Senior High School'],
] as const;

export const schoolSetupSteps = [
  ['SCHOOL_PROFILE', 'School Profile', 'Basic school information and branding.'],
  ['ACADEMIC_YEAR_TERMS', 'Academic Year & Terms', 'Create academic years and period dates.'],
  ['CLASSES_STREAMS', 'Classes & Streams', 'Set up class levels and streams.'],
  ['SUBJECTS', 'Subjects', 'Add and manage school subjects.'],
  ['GRADING_ASSESSMENTS', 'Grading & Assessments', 'Configure assessment types, weights and grading scale.'],
  ['FINISH', 'Finish', 'Review and save your school setup.'],
] as const;
