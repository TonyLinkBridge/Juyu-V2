import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./tests/e2e',testMatch:'activity-isolated.spec.ts',workers:1,fullyParallel:false,timeout:90000,use:{viewport:{width:1440,height:1000},trace:'retain-on-failure'},projects:[{name:'desktop'},{name:'mobile',use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}]});
