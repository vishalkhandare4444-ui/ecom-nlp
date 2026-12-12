const dotenv = require("dotenv")
const mongoose = require('mongoose');

dotenv.config({path: '../config.env'});

const dataBaseLocation = process.env.DATABASE

mongoose.connect(dataBaseLocation,{
    useNewUrlParser: true,
    useUnifiedTopology: true,
})

