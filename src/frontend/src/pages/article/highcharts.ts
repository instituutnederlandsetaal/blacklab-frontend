import Highcharts from 'highcharts';
import 'highcharts/modules/exporting';
import 'highcharts/modules/export-data';
import 'highcharts/modules/boost';

// Highcharts 13 leaves PDF out of the default menu. Keep the existing server-backed option.
const exportMenuItems = Highcharts.getOptions().exporting?.buttons?.contextButton?.menuItems ?? [];
Highcharts.setOptions({ palette: { colorScheme: 'light' }, exporting: { buttons: { contextButton: {
	menuItems: exportMenuItems.flatMap(item => item === 'downloadSVG' ? ['downloadPDF', item] : [item]),
} } } });

export { Chart } from 'highcharts-vue';
export default Highcharts;
