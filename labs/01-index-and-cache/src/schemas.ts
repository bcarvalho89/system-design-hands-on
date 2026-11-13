export const linkBodySchema = {
    body: {
        type: 'object',
        required: ['url'],
        properties: {
            url: {
                type: 'string',
                format: 'uri',
                pattern: "^http(s)?://"
            }
        }
    }
}