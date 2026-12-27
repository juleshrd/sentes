export const SESSION_TYPES = [
	'Repos', 'Récup', 'Renfo', 'EF', 'Qualité', 'Escaliers', 'Sortie longue', 'Course'
] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export interface Day {
	date: string;
	steps: number | null;
	step_goal: number | null;
	/** Everything covered on foot, runs included. */
	distance_m: number | null;
	/** The part covered in recorded runs. */
	run_m: number | null;
	/** Time and climb of those runs. */
	run_s: number | null;
	climb_m: number | null;
	rhr: number | null;
	stress: number | null;
	battery_max: number | null;
	battery_min: number | null;
	hrv: number | null;
	hrv_low: number | null;
	hrv_high: number | null;
	sleep_s: number | null;
	sleep_score: number | null;
	deep_s: number | null;
	rem_s: number | null;
	light_s: number | null;
	awake_s: number | null;
	sleep_stress: number | null;
	bed: string | null;
	wake: string | null;
	vo2max: number | null;
	nap_min: number | null;
	/** What the runner says they walked. Wins over `steps`, which the watch keeps refreshing. */
	steps_manual: number | null;
	/** 1 when the watch was worn for part of the day only: `steps` is then too low. */
	worn_part: 0 | 1 | null;
	brief: string | null;
	brief_by: string | null;
}

/** Heart-rate zones for running, in bpm. `floors` holds where each of the five starts. */
export interface HeartZones {
	floors: number[];
	max: number | null;
	resting: number | null;
	threshold: number | null;
	/** How the watch works them out, in Garmin's words. */
	method: string | null;
}

/** From `start` on, the time to get up. `wake` is null for a pause, `weekend` when it is the same. */
export interface WakeStep {
	start: string;
	wake: string | null;
	weekend: string | null;
}

export interface Activity {
	id: string;
	source: string;
	source_id: string;
	date: string;
	start: string;
	name: string;
	sport: string;
	place: string | null;
	distance_m: number | null;
	duration_s: number;
	moving_s: number | null;
	gain_m: number | null;
	loss_m: number | null;
	hr: number | null;
	hr_max: number | null;
	speed: number | null;
	gap_speed: number | null;
	cadence: number | null;
	power: number | null;
	kcal: number | null;
	te: number | null;
	te_anaerobic: number | null;
	z1: number | null;
	z2: number | null;
	z3: number | null;
	z4: number | null;
	z5: number | null;
}

/** [distance in metres, elevation in metres, heart rate or null, elapsed seconds] */
export type TrackPoint = [number, number, number | null, number];
export interface Climb {
	from_m: number;
	to_m: number;
	gain_m: number;
	grade: number;
	hr: number | null;
	duration_s: number;
}
export interface Track {
	points: TrackPoint[];
	climbs: Climb[];
}

/** [longitude, latitude, distance in metres]: the shape of an outing, light enough to send to a phone. */
export type LinePoint = [number, number, number];

export const BLOCK_KINDS = [
	'warmup', 'easy', 'run_walk', 'interval', 'climbs', 'strides', 'strength', 'cooldown', 'other'
] as const;
/** One part of a session. What was planned, then what was really done. */
export interface Block {
	kind: (typeof BLOCK_KINDS)[number];
	label: string;
	/** Name of the strength circuit to follow. `reps` is then the number of rounds. */
	circuit?: string;
	reps?: number;
	/** Length of the part, or of one repetition when there are several. */
	minutes?: number;
	/** The same in distance. */
	metres?: number;
	/** `4:30` per kilometre. */
	pace?: string;
	/** Between two repetitions. Walked, in a run_walk block. */
	rest_min?: number;
	intensity?: string;
	note?: string;
	done_reps?: number;
	done_minutes?: number;
	done_note?: string;
}

/** The repetitions of one block, as run. Paces in seconds per kilometre. */
export interface RepSet {
	/** Its place in the blocks of the session. */
	block: number;
	target_s: number | null;
	reps: { pace_s: number; seconds: number; metres: number; hr: number | null }[];
	pace_s: number;
	hr: number | null;
}

export interface Session {
	id: number;
	date: string;
	position: number;
	type: SessionType;
	title: string;
	detail: string | null;
	blocks: Block[];
	planned_min: number | null;
	/** The first version of the session, kept when the plan is adapted. */
	original: { date: string; type: string; title: string; planned_min: number | null } | null;
	reason: string | null;
	done: 0 | 1;
	/** 1 while the figures come from the watch only, and may be refreshed by it. */
	auto: 0 | 1;
	actual_min: number | null;
	km: number | null;
	gain_m: number | null;
	rating: number | null;
	/** How hard it felt, as the runner said. Not the same as `rating`. */
	effort: EffortLevel | null;
	feeling: string | null;
	context: string | null;
	/** What the runner said about the session, as closed-list codes. */
	tags: SessionTag[];
	/** Who came along, in the runner's words. */
	companions: string[];
	coach: string | null;
	logged_by: string | null;
}

export const EFFORT_LEVELS = ['very_easy', 'easy', 'moderate', 'hard', 'very_hard'] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

export const SESSION_TAGS = [
	'legs_fresh', 'legs_heavy', 'legs_sore', 'breath_easy', 'breath_short', 'heart_high',
	'tired', 'hard_to_start', 'too_fast', 'held_back', 'soft_ground', 'cut_short',
	'extended', 'interrupted', 'busy_day'
] as const;
export type SessionTag = (typeof SESSION_TAGS)[number];

export const FACT_KINDS = ['history', 'equipment', 'terrain', 'availability', 'preference', 'level', 'health', 'life'] as const;
/** Something lasting about the runner, that plans must respect. */
export interface Fact {
	id: number;
	kind: (typeof FACT_KINDS)[number];
	text: string;
	/** When it dates from, as told: `2021`, `mars 2024`… */
	since: string | null;
	/** ISO weekdays, 1 Monday to 7 Sunday. Availability facts only. */
	avoid_days: number[];
	created_at: string;
}

export interface CircuitExercise {
	name: string;
	reps?: number;
	seconds?: number;
	per_side?: boolean;
	note?: string;
}
export interface Circuit {
	name: string;
	rounds: number;
	rest_s: number;
	exercises: CircuitExercise[];
	note: string | null;
}

export const SYMPTOM_CODES = [
	'nausea', 'vomiting', 'bloating', 'stomach_cramps', 'reflux', 'urgent_toilet', 'side_stitch', 'taste_fatigue'
] as const;
export type SymptomCode = (typeof SYMPTOM_CODES)[number];

export const PRODUCT_KINDS = ['drink', 'gel', 'bar', 'fruit', 'savoury', 'electrolytes', 'other'] as const;
export interface Product {
	id: number;
	name: string;
	brand: string | null;
	kind: (typeof PRODUCT_KINDS)[number];
	/** What one unit is: a gel, a 40 g scoop… The figures below are for one of these. */
	serving: string | null;
	carbs_g: number | null;
	/** Glucose to fructose, e.g. `1:0.8`. */
	ratio: string | null;
	sodium_mg: number | null;
	caffeine_mg: number | null;
	/** Servings left at home, when followed. */
	stock: number | null;
	note: string | null;
}

export interface FuelItem {
	product: string;
	quantity: number;
	carbs_g?: number;
}
/** The nutrition side of a session: the target, then what was taken and how it went. */
export interface Fuel {
	session_id: number;
	planned_gh: number | null;
	plan: string | null;
	carbs_g: number | null;
	minutes: number | null;
	items: FuelItem[];
	fluid_ml: number | null;
	electrolytes: string | null;
	every_min: number | null;
	meal_before: string | null;
	/** 10 is perfect. */
	gut: number | null;
	/** null: not said. Empty: none. */
	symptoms: string[] | null;
	note: string | null;
}

export const ISSUE_KINDS = ['pain', 'illness', 'fatigue', 'other'] as const;
export const BODY_PARTS = [
	'foot', 'ankle', 'achilles', 'calf', 'shin', 'knee', 'quad', 'hamstring', 'groin', 'hip', 'glute', 'lower_back', 'upper_body'
] as const;
export type BodyPart = (typeof BODY_PARTS)[number];
export const ISSUE_SIDES = ['left', 'right', 'both'] as const;
export type IssueSide = (typeof ISSUE_SIDES)[number];
export interface Issue {
	id: number;
	kind: (typeof ISSUE_KINDS)[number];
	label: string;
	start: string;
	end: string | null;
	body_part: BodyPart | null;
	side: IssueSide | null;
	log: { date: string; severity: number | null; note: string | null }[];
	earlier: { id: number; start: string; end: string | null }[];
}

export interface Week {
	start: string;
	phase: string | null;
	goal: string | null;
}

/** What the assistant wrote about the week that starts on `start`. */
export interface WeekReview {
	start: string;
	text: string;
	/** What it would change in the weeks to come. The plan only moves through a proposal. */
	adjust: string | null;
	author: string | null;
	written_at: number;
}

export interface Race {
	id: number;
	name: string;
	date: string;
	place: string | null;
	distance_km: number | null;
	gain_m: number | null;
	time_limit_min: number | null;
	target_min: number | null;
	goal: string | null;
	main: 0 | 1;
	status: string | null;
	result: string | null;
	/** Official time, stops included. */
	result_min: number | null;
	note: string | null;
	url: string | null;
}

/** The course of a race, from a GPX file. */
export interface RaceRoute {
	name: string | null;
	line: LinePoint[];
	/** Distance and height, both in metres, at even steps. Empty when the file has no heights. */
	profile: [number, number][];
	distance_m: number;
	gain_m: number | null;
	loss_m: number | null;
	climbs: Pick<Climb, 'from_m' | 'to_m' | 'gain_m' | 'grade'>[];
	/** Named places of the file, and where the course goes past them. */
	places: { name: string; at_m: number[] }[];
}
export interface RacePoint {
	name: string;
	km: number;
	kind: 'aid' | 'water' | 'crew' | 'check';
	/** On the clock. */
	cutoff?: string;
	stop_min?: number;
	offers?: string;
	/** From here to the next point. */
	take?: FuelItem[];
	fluid_ml?: number;
	note?: string;
}
export interface RaceSheet {
	race_id: number;
	start: string | null;
	fade_pct: number | null;
	planned_gh: number | null;
	aid_stop_min: number | null;
	points: RacePoint[];
	gear: string[];
	advice: string[];
	author: string | null;
}

export type PlaceKind = 'summit' | 'pass' | 'view' | 'spot' | 'castle' | 'park';
export interface Place { name: string; kind: PlaceKind; lon: number; lat: number; ele: number | null }
/** Ground an outing was the first to cover. */
export interface Discovery {
	id: string;
	date: string;
	/** Stretches of its route, in metres from the start. */
	fresh: [number, number][];
	fresh_m: number;
	places: Place[];
}

/** The whole map, or as it stood after `outing`, with what that one added. */
export interface ExploredMap {
	/** Paths followed before the outing, or all of them. */
	known: [number, number][][];
	/** Where outings start and finish: what a shared picture must hide. */
	ends: [number, number][];
	total_m: number;
	places: (Place & { outing: string })[];
	months: { month: string; fresh_m: number }[];
	outing: (Discovery & { title: string; line: LinePoint[] }) | null;
	habits: Habits | null;
}

/** A stretch of path and how many outings took it. */
export interface Trodden { line: [number, number][]; passes: number; length_m: number }
export interface Habits {
	/** From how many outings a path is a trace, a footpath, a trail, a boulevard: it depends on the runner. */
	steps: [number, number, number, number];
	paths: Trodden[];
	/** The paths taken most, busiest first. */
	favourites: { /** A street or a trail. */ name: string | null; near: string | null; passes: number; length_m: number; lines: [number, number][][] }[];
}

export interface WrappedOuting { id: string; date: string; place: string | null; distance_m: number | null; duration_s: number; gain_m: number | null }
export interface Wrapped {
	year: number;
	/** First day with something recorded: the year may start late. */
	from: string;
	sessions: number; outings: number; seconds: number; run_m: number; walk_m: number; gain_m: number;
	kinds: { kind: 'run' | 'walk' | 'strength' | 'ride' | 'swim' | 'other'; count: number }[];
	days: { date: string; seconds: number }[];
	streak: { length: number; from: string; to: string };
	weeks: { length: number; from: string; to: string };
	months: { run_m: number; seconds: number; sessions: number }[];
	weekdays: number[];
	times: number[];
	earliest: string | null;
	towns: { name: string; count: number }[];
	town_count: number;
	longest: WrappedOuting | null; climb: WrappedOuting | null; endurance: WrappedOuting | null; fastest: WrappedOuting | null;
	people: { name: string; count: number }[];
	rating: { average: number; count: number; great: number } | null;
	races: { title: string; date: string }[];
}
export interface WrappedMap {
	habits: Habits;
	view: [number, number][];
	/** Starts and finishes, to hide in a shared picture. */
	ends: [number, number][];
	/** Never run before this year. */
	fresh_m: number | null;
	/** Different paths, each counted once. */
	distinct_m: number;
	places: string[];
}
