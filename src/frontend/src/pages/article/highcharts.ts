import Highcharts from 'highcharts';
import 'highcharts/modules/exporting';
import 'highcharts/modules/export-data';
import 'highcharts/modules/boost';

Highcharts.setOptions({
	palette: { colorScheme: 'light' },
	exporting: {
		local: true,
		fallbackToExportServer: false,
		// An explicit font keeps Highcharts from fetching stylesheets and fonts during export.
		chartOptions: { chart: { style: { fontFamily: 'Arial, sans-serif' } } },
	},
});

export { Chart } from 'highcharts-vue';
export default Highcharts;
