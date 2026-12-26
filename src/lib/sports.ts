export const isRun = (sport: string) => /running|run$/.test(sport);
export const isIndoor = (sport: string) => /treadmill|indoor|virtual/.test(sport);
