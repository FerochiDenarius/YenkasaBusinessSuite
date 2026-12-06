"""Configure the local API test process before any test module imports it."""
import os

# Settings and the database engine are constructed at application import time.
# Never inherit a desktop installation's database or production activation settings.
os.environ['LOCAL_DATABASE_URL'] = 'sqlite://'
os.environ['APP_ENV'] = 'testing'
os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
os.environ.pop('YENKASA_DATA_DIR', None)
