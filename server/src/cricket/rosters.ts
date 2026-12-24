export interface TeamRoster {
  name: string;
  shortName: string;
  batters: string[];
  bowlers: string[];
}

export const DEMO_TEAM_A: TeamRoster = {
  name: 'Mumbai Mavericks',
  shortName: 'MMV',
  batters: [
    'Aarav Mehta',
    'Rohan Kulkarni',
    'Devansh Sharma',
    'Kabir Nair',
    'Siddharth Rao',
    'Vivaan Joshi',
    'Pranav Desai',
    'Nikhil Verma',
    'Harsh Iyer',
    'Arjun Malhotra',
    'Kunal Pawar',
  ],
  bowlers: [
    'Harsh Iyer',
    'Arjun Malhotra',
    'Kunal Pawar',
    'Pranav Desai',
    'Nikhil Verma',
  ],
};

export const DEMO_TEAM_B: TeamRoster = {
  name: 'Chennai Chargers',
  shortName: 'CHC',
  batters: [
    'Karthik Subramanian',
    'Vikram Sundar',
    'Surya Krishnan',
    'Ashwin Natarajan',
    'Deepak Raj',
    'Adithya Menon',
    'Raghav Pillai',
    'Varun Balaji',
    'Manoj Kumar',
    'Tejas Reddy',
    'Santhosh Babu',
  ],
  bowlers: [
    'Manoj Kumar',
    'Tejas Reddy',
    'Santhosh Babu',
    'Varun Balaji',
    'Raghav Pillai',
  ],
};

export function getRosterByTeamName(teamName: string): TeamRoster {
  if (teamName === DEMO_TEAM_B.name) return DEMO_TEAM_B;
  return DEMO_TEAM_A;
}
