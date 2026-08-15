

export async function tool(args = {location : "Manali, HP"}){
        let report = {}
        let {location} = args 
    try {
        const geoReportCall =await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&language=en&format=json`)

        const geoReport = await geoReportCall.json()

        report.name = geoReport.results[0]?.name
        report.longitude = geoReport.results[0]?.longitude
        report.latitude = geoReport.results[0]?.latitude
        report.elevation = geoReport.results[0]?.elevation
        report.state = geoReport.results[0]?.admin1
        report.dist = geoReport.results[0]?.admin2
        report.timezone = geoReport.results[0]?.timezone

        const whetherReportCall = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${report.latitude}&longitude=${report.longitude}&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m&timezone=${encodeURIComponent(report.timezone || 'auto')}`)

        const whetherReport = await whetherReportCall.json()

        report.timezone_abbreviation = whetherReport.timezone_abbreviation
        report.units = whetherReport.current_units
        report.weather = whetherReport.current

        const aqiReportCall = await fetch(
            `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${report.latitude}&longitude=${report.longitude}&current=us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=${encodeURIComponent(report.timezone || 'auto')}`
        );
        const aqiReport = await aqiReportCall.json();

        report.air_quality = aqiReport.current;
        report.air_quality_units = aqiReport.current_units;

        return {status : 'success' , query : location , output : report}

    } catch (error) {
        return {status :'error' , error : error}
    }
   

}

