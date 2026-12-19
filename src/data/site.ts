// All site content lives here. Every claim comes from the owner's approved GitHub
// profile README or from the public READMEs of the listed repositories.

export const person = {
  name: 'Arisudan TH.',
  role: 'Embedded systems · Robotics · Autonomous AI',
  location: 'Chennai, India',
  status: 'Open to work',
  email: 'arisudant@gmail.com', // already public on the GitHub profile
  github: 'https://github.com/Arisudan',
  linkedin: 'https://linkedin.com/in/arisudanth',
  intro:
    'I build systems that sense, understand and act: autonomous UAVs, Visual SLAM pipelines and edge-AI perception on NVIDIA Jetson.',
  about:
    'Most of my work sits where hardware meets software: flight firmware and radio links, ground-station tools, and perception that runs on small onboard computers. I also build open-source software for public-benefit problems, such as offline search-and-rescue survey planning.',
};

export const focus = [
  {
    title: 'UAV autonomy',
    text: 'GPS-denied indoor flight, camera-guided navigation, obstacle avoidance from depth.',
  },
  {
    title: 'Perception and SLAM',
    text: 'Visual and visual-inertial SLAM, detection, optical flow.',
  },
  {
    title: 'Flight software',
    text: 'Betaflight firmware builds, ELRS link, PyQt6 ground station, blackbox log analysis.',
  },
  {
    title: 'Open source',
    text: 'Offline search-and-rescue survey planning on PyPI, plus fixes to flight-control projects.',
  },
];

export type Project = {
  name: string;
  tag: string;
  text: string;
  stack: string[];
  href: string;
};

export const featured: Project[] = [
  {
    name: 'SweepSAR',
    tag: 'On PyPI · MIT',
    text: 'Plans search-and-rescue drone surveys offline: lawn-mower coverage, battery-aware sorties, keep-out zones, QGroundControl export. Planning only, it never controls a vehicle.',
    stack: ['Python', 'No dependencies', 'QGroundControl'],
    href: 'https://github.com/Arisudan/sweepsar',
  },
  {
    name: 'Drone 1.5',
    tag: 'Public',
    text: 'GPS-denied autonomous indoor quadrotor.',
    stack: ['PX4', 'Jetson Orin NX', 'RealSense D435i', 'LiDAR', 'Gazebo'],
    href: 'https://github.com/Arisudan/Drone-1.5',
  },
  {
    name: 'Walle GCS',
    tag: 'Ground station',
    text: 'Ground control station for a Betaflight and ELRS FPV drone. Reads CRSF telemetry from a RadioMaster transmitter over USB, shows the DJI O4 video feed, and runs detection, depth, tracking and SLAM engines on the live feed.',
    stack: ['Python', 'CRSF', 'Betaflight', 'ELRS'],
    href: 'https://github.com/Arisudan/Walle_GCS',
  },
  {
    name: 'droneforge-toolkit',
    tag: 'CLI tool',
    text: 'flightlog: a small, dependency-free command line tool that analyses CSV logs exported from Betaflight Blackbox with blackbox_decode.',
    stack: ['Python 3.9+', 'Standard library only'],
    href: 'https://github.com/Arisudan/droneforge-toolkit',
  },
];

export const perception: Project[] = [
  {
    name: 'ORB-SLAM3 on ROS 2 Jazzy',
    tag: 'Guide',
    text: 'Step-by-step setup of ORB-SLAM3 with an Intel RealSense D435i on ROS 2 Jazzy and Ubuntu 24.04, from a fresh install.',
    stack: ['ORB-SLAM3', 'RealSense', 'ROS 2'],
    href: 'https://github.com/Arisudan/ORB_SLAM3_D435i_ROS2_Jazzy_Setup',
  },
  {
    name: 'Lane Detection',
    tag: 'ADAS',
    text: 'Lane and object detection for driver assistance.',
    stack: ['YOLOv8', 'OpenCV', 'Hough'],
    href: 'https://github.com/Arisudan/Lane-Detection-YOLO-V8',
  },
  {
    name: 'Optical Flow',
    tag: 'Notes and code',
    text: 'Lucas-Kanade motion estimation, with a quick reference to the telemetry values derived from two consecutive frames.',
    stack: ['OpenCV', 'Python'],
    href: 'https://github.com/Arisudan/Optical-Flow-using-Lucas-Kanade',
  },
];

export const more: { name: string; text: string; href: string }[] = [
  {
    name: 'Walle FPV',
    text: 'FPV UAV with companion-computer integration.',
    href: 'https://github.com/Arisudan/Walle_FPV',
  },
  {
    name: 'ASTER',
    text: 'AI infotainment with voice assistant and emotion recognition.',
    href: 'https://github.com/Arisudan/AI-Enhanced-Infotainment-System',
  },
  {
    name: 'QuickSplit Pro',
    text: 'Client-side group bill splitting with voice input, receipt OCR and unequal shares.',
    href: 'https://github.com/Arisudan/QuickSplit-Pro',
  },
  {
    name: 'Embedded Careers Hub',
    text: 'Curated career-portal links for embedded, real-time, firmware and semiconductor companies.',
    href: 'https://github.com/Arisudan/Embedded-Careers-Hub',
  },
];

export const contributions = [
  {
    repo: 'betaflight/betaflight',
    id: '#16229',
    title: 'Dynamic notch: subtract a neighbour shared by two peaks only once from the noise floor',
    note: 'Fixes issue #15802. Includes a new unit test that fails before the change and passes after. Labelled as a bugfix by a maintainer.',
    status: 'Open',
    href: 'https://github.com/betaflight/betaflight/pull/16229',
  },
  {
    repo: 'kestrel-research/flypi',
    id: '#45',
    title: 'Add get_param and set_param with a ParamError type',
    note: 'Fixes issue #31. 21 new tests, 122 passing, lint and type checks clean. Tested against the repository fake vehicle, not real hardware.',
    status: 'Open',
    href: 'https://github.com/kestrel-research/flypi/pull/45',
  },
  {
    repo: 'vishwagw/KOMPAS-GCS',
    id: '#40 to #43',
    title: 'Lint in CI, remove unused dependencies, real test assertions, --version flag',
    note: 'Four pull requests for four open issues, all merged by the maintainer. Also documented why the repository CI was already failing on a new runner image.',
    status: 'Merged',
    href: 'https://github.com/vishwagw/KOMPAS-GCS/pulls?q=is%3Apr+author%3AArisudan',
  },
];

export const journey = [
  {
    when: 'Now',
    what: 'Software Engineer Intern',
    where: 'HTIC, IIT Madras Research Park · Chennai',
  },
  {
    when: 'Industry',
    what: 'Automotive Intern, 3 months',
    where: 'Jayem Automotives Pvt. Ltd. · Coimbatore',
  },
  {
    when: '2024 to 2026',
    what: 'M.E. Embedded and Real-Time Systems',
    where: 'PSG College of Technology · Coimbatore',
  },
  {
    when: '2020 to 2024',
    what: 'B.E. Electrical and Electronics Engineering',
    where: "St. Joseph's College of Engineering",
  },
];

export const recognition = [
  'IEEE EU-REKA 2023: Finalist',
  'Former Vice Chairperson, IEEE SJCE Student Branch',
  'Former Chairperson, IEEE SIGHT SJCE',
  'Volunteer, IEEE Madras Section',
  'Global Marketing Designer, IEEE Young Professionals',
];

export const stack: { group: string; items: string[] }[] = [
  { group: 'Languages', items: ['C', 'C++', 'Python', 'Bash'] },
  {
    group: 'Flight and robotics',
    items: ['PX4', 'Betaflight', 'ELRS', 'MAVLink', 'ROS 2', 'Gazebo'],
  },
  {
    group: 'Perception and AI',
    items: ['OpenCV', 'PyTorch', 'TensorFlow', 'YOLO', 'ORB-SLAM3', 'RealSense', 'NVIDIA Jetson'],
  },
  {
    group: 'Embedded',
    items: ['FreeRTOS', 'STM32', 'ESP32', 'Arduino', 'CAN', 'LIN', 'Embedded Linux'],
  },
  { group: 'Tools', items: ['Linux', 'Docker', 'Git', 'CMake', 'MATLAB'] },
];

export const asOf = '19 Dec 2026';
