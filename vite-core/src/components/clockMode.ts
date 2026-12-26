export type ClockMode = 'off' | 'brief' | 'permanent' | 'flash';
export const CLOCK_MODES = [{value:'off',label:'Off'},{value:'brief',label:'5 sec'},{value:'permanent',label:'Permanent'},{value:'flash',label:'Flashing'}] as const;
